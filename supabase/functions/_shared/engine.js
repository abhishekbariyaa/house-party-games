import promptsData from './prompts.json' with { type: 'json' };
export const GAME_LIMITS = {
    CHAMELEON: [3, 12], WAVELENGTH: [2, 15], FAKIN_IT: [3, 10], HOT_TAKES: [2, 12],
};
export function roundPauseReason(room) {
    if (room.activeGame === 'LOBBY' || room.activeGame === 'RECEIPT' || room.phase === 'REVEAL')
        return null;
    const ids = room.roundPlayerIds;
    if (!ids?.length)
        return 'This round has no player list. Return to the lobby to start again.';
    const missing = ids.map((id) => room.players.find((p) => p.id === id)).filter((p) => !p || !p.isConnected || p.isAFK);
    if (missing.length) {
        const names = missing.map((p) => p?.name || 'A player').join(', ');
        return `${names} ${missing.length === 1 ? 'is' : 'are'} disconnected or away. Wait for them to return, or restart from the lobby.`;
    }
    return null;
}
export function updateRoundPause(room, now = Date.now()) {
    const reason = roundPauseReason(room);
    if (reason && !room.pausedAt)
        return { ...room, pausedAt: now };
    if (!reason && room.pausedAt) {
        const elapsed = Math.max(0, now - room.pausedAt);
        const gameState = room.gameState?.countdownEndAt
            ? { ...room.gameState, countdownEndAt: room.gameState.countdownEndAt + elapsed }
            : room.gameState;
        return { ...room, pausedAt: null, timerEndAt: room.timerEndAt ? room.timerEndAt + elapsed : null, gameState };
    }
    return room;
}
// A tie has no unique winner. The hidden player escapes in that case.
export function uniqueMostVoted(votes) {
    const counts = new Map();
    for (const target of Object.values(votes))
        counts.set(target, (counts.get(target) || 0) + 1);
    const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    return ranked.length && (ranked.length === 1 || ranked[0][1] > ranked[1][1]) ? ranked[0][0] : null;
}
const soundFX = new Proxy({}, { get: () => () => { } });
const networkManager = { broadcastState() { } };
function random() {
    return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
}
function shuffled(values) {
    const result = [...values];
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
}
export function createEngine(initialRoom) {
    let room = structuredClone(initialRoom);
    const host = room.players.find(p => p.isHost);
    const get = () => ({ room, localPlayer: room.players.find(p => p.id === host.id) || host, ...actions });
    const set = (patch) => { if (patch.room)
        room = patch.room; };
    const actions = {
        handleIncomingIntent: (intent) => {
            const state = get();
            if (!state.localPlayer.isHost || !state.room)
                return;
            let room = { ...state.room };
            const { playerId, action, data } = intent;
            const sender = room.players.find((p) => p.id === playerId && p.isConnected && (!p.isAFK || action === 'TOGGLE_AFK'));
            if (action !== 'JOIN_ROOM' && !sender)
                return;
            if (room.activeGame !== 'LOBBY' && action !== 'JOIN_ROOM' && !room.roundPlayerIds?.includes(playerId))
                return;
            if (roundPauseReason(room) && action !== 'JOIN_ROOM')
                return;
            if (action === 'TOGGLE_AFK' && room.activeGame !== 'LOBBY')
                return;
            if (action === 'MARK_READY' && (room.phase !== 'DEAL' || !room.roundPlayerIds?.includes(playerId)))
                return;
            if (action.startsWith('HOST_') || action === 'FAKIN_IT_TRIGGER_COUNTDOWN') {
                if (playerId !== state.localPlayer.id)
                    return;
            }
            if (action === 'SUBMIT_VOTE') {
                if (room.phase !== 'VOTING' || room.gameState?.votes?.[playerId])
                    return;
                if (room.activeGame === 'HOT_TAKES') {
                    if (playerId === room.gameState?.speakerId || !['TRUTH', 'BLUFF'].includes(data))
                        return;
                }
                else if (!room.roundPlayerIds?.includes(data))
                    return;
            }
            if (action === 'CHAMELEON_END_SPEAKER_TURN' &&
                (room.phase !== 'ACTION' || room.gameState?.speakerOrder?.[room.gameState.currentSpeakerIndex] !== playerId))
                return;
            if (action === 'CHAMELEON_GUESS_WORD' &&
                (room.phase !== 'REVEAL' || !room.gameState?.chameleonCaught || room.gameState?.chameleonGuess ||
                    (playerId !== room.gameState?.chameleonId && !(playerId === state.localPlayer.id && data === 'TIMEOUT_NONE')) ||
                    (data !== 'TIMEOUT_NONE' && !room.gameState.words.includes(data))))
                return;
            if (action === 'WAVELENGTH_SUBMIT_CLUE' &&
                (room.phase !== 'ACTION' || playerId !== room.gameState?.psychicId || typeof data !== 'string' || !data.trim()))
                return;
            if ((action === 'WAVELENGTH_TUNE_VALUE' || action === 'LOCK_DIAL') &&
                (room.phase !== 'VOTING' || playerId === room.gameState?.psychicId || room.gameState?.lockedGuesses?.[playerId] || !Number.isFinite(Number(data))))
                return;
            if (action === 'FAKIN_IT_TRIGGER_COUNTDOWN' && room.phase !== 'DEAL')
                return;
            if (action === 'FAKIN_IT_TRIGGER_COUNTDOWN' && !room.roundPlayerIds?.every((id) => room.roundReadyIds?.includes(id)))
                return;
            switch (action) {
                case 'MARK_READY': {
                    room.roundReadyIds = [...new Set([...(room.roundReadyIds || []), playerId])];
                    break;
                }
                case 'JOIN_ROOM': {
                    if (!data || data.id !== playerId || typeof data.name !== 'string')
                        return;
                    if (!room.players.some((p) => p.id === playerId)) {
                        const maxPlayers = GAME_LIMITS[room.plannedGame || 'LOBBY']?.[1] || 12;
                        if (room.activeGame !== 'LOBBY' || room.players.filter((p) => p.isConnected).length >= maxPlayers)
                            return;
                        room.players = [...room.players, { ...data, isHost: false, isConnected: true, isAFK: false, score: 0,
                                stats: { bluffsWon: 0, correctVotes: 0, timesFooled: 0 } }];
                    }
                    else {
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
                    }
                    else {
                        room.players = room.players.map((p) => p.id === playerId ? { ...p, isAFK: !p.isAFK } : p);
                    }
                    break;
                }
                case 'SUBMIT_VOTE': {
                    if (room.activeGame === 'CHAMELEON' && room.gameState) {
                        const gs = { ...room.gameState };
                        gs.votes = { ...gs.votes, [playerId]: data };
                        room.gameState = gs;
                        // Check if all active non-AFK players voted
                        const activeVoters = room.players.filter((p) => !p.isAFK && p.isConnected && room.roundPlayerIds?.includes(p.id));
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
                            }
                            else {
                                // Chameleon escaped immediately!
                                gs.escapeWon = true;
                                soundFX.buzzer();
                                get().calculateScores(room);
                                return;
                            }
                        }
                    }
                    else if (room.activeGame === 'FAKIN_IT' && room.gameState) {
                        const gs = { ...room.gameState };
                        gs.votes = { ...gs.votes, [playerId]: data };
                        room.gameState = gs;
                        const activeVoters = room.players.filter((p) => !p.isAFK && p.isConnected && room.roundPlayerIds?.includes(p.id));
                        if (Object.keys(gs.votes).length >= activeVoters.length) {
                            const mostVotedPlayerId = uniqueMostVoted(gs.votes);
                            gs.voteTie = mostVotedPlayerId === null;
                            gs.fakerCaught = mostVotedPlayerId === gs.fakerId;
                            room.gameState = gs;
                            room.phase = 'REVEAL';
                            get().calculateScores(room);
                            return;
                        }
                    }
                    else if (room.activeGame === 'HOT_TAKES' && room.gameState) {
                        const gs = { ...room.gameState };
                        gs.votes = { ...gs.votes, [playerId]: data }; // 'TRUTH' or 'BLUFF'
                        room.gameState = gs;
                        // Non-speaker active players
                        const voters = room.players.filter((p) => !p.isAFK && p.isConnected && room.roundPlayerIds?.includes(p.id) && p.id !== gs.speakerId);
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
                        const gs = { ...room.gameState };
                        if (gs.currentSpeakerIndex + 1 < gs.speakerOrder.length) {
                            gs.currentSpeakerIndex += 1;
                            soundFX.relayClick();
                        }
                        else {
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
                        const gs = { ...room.gameState };
                        const guessedWord = data;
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
                        const gs = { ...room.gameState };
                        gs.clue = data.trim();
                        room.gameState = gs;
                        room.phase = 'VOTING'; // Tuning phase
                        room.timerEndAt = Date.now() + 60000;
                        soundFX.coinChime();
                    }
                    break;
                }
                case 'WAVELENGTH_TUNE_VALUE': {
                    if (room.activeGame === 'WAVELENGTH' && room.gameState) {
                        const gs = { ...room.gameState };
                        gs.guesses[playerId] = Math.max(0, Math.min(100, Math.round(Number(data))));
                        room.gameState = gs;
                    }
                    break;
                }
                case 'LOCK_DIAL': {
                    if (room.activeGame === 'WAVELENGTH' && room.gameState) {
                        const gs = { ...room.gameState };
                        const val = Math.max(0, Math.min(100, Math.round(Number(data ?? gs.guesses[playerId] ?? 50))));
                        gs.guesses[playerId] = val;
                        gs.lockedGuesses[playerId] = true;
                        room.gameState = gs;
                        soundFX.relayClick();
                        // Check if all non-psychic players locked
                        const guessers = room.players.filter((p) => !p.isAFK && p.isConnected && room.roundPlayerIds?.includes(p.id) && p.id !== gs.psychicId);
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
                        const gs = { ...room.gameState };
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
                        const gs = { ...room.gameState };
                        const sender = room.players.find((p) => p.id === playerId);
                        const badgeType = data.badge;
                        const emojiMap = { SUS: '🚨', SPICY: '🔥', CAP: '🧢' };
                        const newBadge = {
                            id: random().toString(36).substring(2, 8),
                            senderId: playerId,
                            senderName: sender?.name || 'GUEST',
                            badge: badgeType,
                            emoji: emojiMap[badgeType],
                            x: Math.floor(random() * 70) + 15,
                            timestamp: Date.now(),
                        };
                        gs.reactions = [...gs.reactions.slice(-15), newBadge];
                        room.gameState = gs;
                        soundFX.rotaryTick();
                    }
                    break;
                }
                case 'HOST_ADVANCE_PHASE': {
                    get().advancePhase(data);
                    return;
                }
                case 'HOST_SET_GAME': {
                    get().startGame(data);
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
            const state = get();
            if (!state.localPlayer.isHost || !state.room)
                return;
            const currentPlayers = state.room.players.filter((p) => !p.isAFK && p.isConnected);
            const limits = GAME_LIMITS[gameType];
            if (!limits || currentPlayers.length < limits[0] || currentPlayers.length > limits[1])
                return;
            soundFX.victoryFanfare();
            let initialGameState = null;
            let initialPhase = 'DEAL';
            let timerEndAt = null;
            if (gameType === 'CHAMELEON') {
                // Select category and 16 words
                const catIndex = Math.floor(random() * promptsData.chameleon.length);
                const chosenCat = promptsData.chameleon[catIndex];
                let words = [...chosenCat.words];
                // Inject custom noun if available
                if (state.room.customNouns.length > 0 && random() > 0.4) {
                    const randNoun = state.room.customNouns[Math.floor(random() * state.room.customNouns.length)];
                    const replaceIdx = Math.floor(random() * words.length);
                    words[replaceIdx] = randNoun;
                }
                const targetWord = words[Math.floor(random() * words.length)];
                const chameleonPlayer = currentPlayers[Math.floor(random() * currentPlayers.length)];
                // Randomized speaker turn order
                const speakerOrder = shuffled(currentPlayers.map((p) => p.id));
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
                };
                initialPhase = 'DEAL';
            }
            else if (gameType === 'WAVELENGTH') {
                const specIndex = Math.floor(random() * promptsData.wavelength.length);
                const spectrum = promptsData.wavelength[specIndex];
                const psychic = currentPlayers[Math.floor(random() * currentPlayers.length)];
                const targetValue = Math.floor(random() * 81) + 10; // 10 to 90
                initialGameState = {
                    spectrum,
                    psychicId: psychic.id,
                    targetValue,
                    clue: '',
                    guesses: {},
                    lockedGuesses: {},
                };
                initialPhase = 'ACTION';
            }
            else if (gameType === 'FAKIN_IT') {
                const faker = currentPlayers[Math.floor(random() * currentPlayers.length)];
                const promptItem = promptsData.fakinIt[Math.floor(random() * promptsData.fakinIt.length)];
                initialGameState = {
                    fakerId: faker.id,
                    taskType: promptItem.type,
                    realPrompt: promptItem.prompt,
                    countdownTriggered: false,
                    countdownEndAt: null,
                    votes: {},
                };
                initialPhase = 'DEAL';
            }
            else if (gameType === 'HOT_TAKES') {
                const speaker = currentPlayers[Math.floor(random() * currentPlayers.length)];
                let statement = promptsData.hotTakes[Math.floor(random() * promptsData.hotTakes.length)];
                // Inject custom noun if available
                if (state.room.customNouns.length > 0 && random() > 0.4) {
                    const noun = state.room.customNouns[Math.floor(random() * state.room.customNouns.length)];
                    statement = `"${noun}" is massively overrated and nobody should ever bring it up again.`;
                }
                const directive = random() > 0.5 ? 'TRUTH' : 'DEVIL';
                initialGameState = {
                    speakerId: speaker.id,
                    statement,
                    directive,
                    reactions: [],
                    votes: {},
                };
                initialPhase = 'DEAL';
            }
            const updatedRoom = {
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
            const state = get();
            if (!state.localPlayer.isHost || !state.room)
                return;
            if (roundPauseReason(state.room))
                return;
            const transitions = {
                CHAMELEON: { DEAL: 'ACTION' },
                FAKIN_IT: { ACTION: 'DISCUSSION', DISCUSSION: 'VOTING' },
                HOT_TAKES: { DEAL: 'ACTION', ACTION: 'VOTING' },
                WAVELENGTH: { VOTING: 'REVEAL' },
            };
            if (transitions[state.room.activeGame]?.[state.room.phase] !== nextPhase)
                return;
            if (state.room.phase === 'DEAL' && !state.room.roundPlayerIds?.every((id) => state.room.roundReadyIds?.includes(id)))
                return;
            let timerEndAt = state.room.timerEndAt;
            if (nextPhase === 'DISCUSSION') {
                timerEndAt = Date.now() + 45000;
            }
            else if (nextPhase === 'ACTION' && state.room.activeGame === 'HOT_TAKES') {
                timerEndAt = Date.now() + 45000;
            }
            else if (nextPhase === 'VOTING' || nextPhase === 'REVEAL') {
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
            const state = get();
            if (!state.localPlayer.isHost || !state.room)
                return;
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
            const state = get();
            if (!state.localPlayer.isHost || !state.room)
                return;
            soundFX.victoryFanfare();
            const updatedRoom = {
                ...state.room,
                activeGame: 'RECEIPT',
                phase: 'SCOREBOARD',
            };
            set({ room: updatedRoom });
            networkManager.broadcastState(updatedRoom);
        },
        resetToLobby: () => {
            const state = get();
            if (!state.localPlayer.isHost || !state.room)
                return;
            soundFX.coinChime();
            const updatedRoom = {
                ...state.room,
                activeGame: 'LOBBY',
                phase: 'LOBBY',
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
            if (!state.room || !state.localPlayer.isHost)
                return;
            const room = { ...(updatedRoom || state.room) };
            if (room.gameState?.roundScores)
                return;
            const { activeGame, gameState } = room;
            const roundScores = {};
            if (activeGame === 'CHAMELEON') {
                const gs = gameState;
                const chameleonCaught = gs.chameleonCaught;
                const guessSuccess = gs.chameleonGuessSuccess;
                if (!chameleonCaught || gs.escapeWon) {
                    // Chameleon escaped completely
                    roundScores[gs.chameleonId] = 200;
                }
                else if (guessSuccess) {
                    // Caught but stole win via sudden death
                    roundScores[gs.chameleonId] = 150;
                }
                else {
                    // Innocents win
                    room.players.forEach((p) => {
                        if (p.id !== gs.chameleonId && room.roundPlayerIds?.includes(p.id)) {
                            roundScores[p.id] = 100;
                        }
                    });
                }
                // Update player stats
                room.players = room.players.map((p) => {
                    if (!room.roundPlayerIds?.includes(p.id))
                        return p;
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
            }
            else if (activeGame === 'WAVELENGTH') {
                const gs = gameState;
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
                        if (diff <= 4)
                            pts = 400; // BULLSEYE!
                        else if (diff <= 10)
                            pts = 300;
                        else if (diff <= 18)
                            pts = 150;
                        roundScores[p.id] = pts;
                    }
                });
                // Operator bonus if room average within ±12
                const avgDiff = guessCount > 0 ? totalDiff / guessCount : 999;
                if (guessCount === (room.roundPlayerIds?.length || 0) - 1 && avgDiff <= 12) {
                    roundScores[gs.psychicId] = 200;
                }
                room.players = room.players.map((p) => {
                    if (!room.roundPlayerIds?.includes(p.id))
                        return p;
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
            }
            else if (activeGame === 'FAKIN_IT') {
                const gs = gameState;
                const fakerCaught = gs.fakerCaught;
                if (fakerCaught) {
                    room.players.forEach((p) => {
                        if (p.id !== gs.fakerId && room.roundPlayerIds?.includes(p.id)) {
                            roundScores[p.id] = 100;
                        }
                    });
                }
                else {
                    roundScores[gs.fakerId] = 250;
                }
                room.players = room.players.map((p) => {
                    if (!room.roundPlayerIds?.includes(p.id))
                        return p;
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
            }
            else if (activeGame === 'HOT_TAKES') {
                const gs = gameState;
                const trueDirective = gs.directive; // 'TRUTH' or 'DEVIL'
                const correctDirectiveGuess = trueDirective === 'TRUTH' ? 'TRUTH' : 'BLUFF';
                let fooledCount = 0;
                room.players.forEach((p) => {
                    if (p.id !== gs.speakerId && room.roundPlayerIds?.includes(p.id)) {
                        const vote = gs.votes[p.id];
                        if (vote === correctDirectiveGuess) {
                            roundScores[p.id] = 100;
                        }
                        else {
                            fooledCount++;
                        }
                    }
                });
                // Speaker earns 100 per fooled player
                const speakerPts = fooledCount * 100;
                roundScores[gs.speakerId] = speakerPts;
                gs.speakerPoints = speakerPts;
                room.players = room.players.map((p) => {
                    if (!room.roundPlayerIds?.includes(p.id))
                        return p;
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
    };
    return { ...actions, getRoom: () => structuredClone(room) };
}
