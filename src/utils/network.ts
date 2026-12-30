import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient, RealtimeChannel } from '@supabase/supabase-js';
import type { Player, PlayerIntentPayload, RoomState } from '../types/game';

const rawUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseUrl = rawUrl.replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

const hasSupabaseConfig = Boolean(
  supabaseUrl && 
  supabaseAnonKey && 
  supabaseUrl !== 'undefined' && 
  supabaseAnonKey !== 'undefined' &&
  !supabaseUrl.includes('your-project-id')
);

// Shared Supabase client instance
export const supabaseClient: SupabaseClient | null = hasSupabaseConfig
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storage: typeof sessionStorage !== 'undefined' ? sessionStorage : undefined,
        storageKey: 'houseparty-auth-v2',
      },
      realtime: {
        params: {
          eventsPerSecond: 20,
        },
      },
    })
  : null;

class ArcadeNetworkManager {
  private channel: RealtimeChannel | null = null;
  private localChannel: BroadcastChannel | null = null;
  private localPlayer: Player | null = null;
  private localPresences = new Map<string, Partial<Player>>();
  private removePageListeners: (() => void) | null = null;
  private onStateSyncCallback: ((state: RoomState) => void) | null = null;
  private onIntentCallback: ((intent: PlayerIntentPayload) => void) | null = null;
  private onPresenceCallback: ((players: Partial<Player>[]) => void) | null = null;

  public isLocalOnly: boolean = !hasSupabaseConfig;

  public async joinRoom(
    roomCode: string,
    player: Player,
    onStateSync: (state: RoomState) => void,
    onIntent: (intent: PlayerIntentPayload) => void,
    onPresenceChange?: (players: Partial<Player>[]) => void,
    onReady?: () => void
  ) {
    this.leaveRoom();

    const normalizedCode = roomCode.toUpperCase().trim();
    this.onStateSyncCallback = onStateSync;
    this.onIntentCallback = onIntent;
    this.onPresenceCallback = onPresenceChange || null;

    if (hasSupabaseConfig && supabaseClient) {
      // The host supplies the current state after the channel is subscribed.
      this.initSupabaseChannel(normalizedCode, player, onReady);
    } else {
      this.initLocalBroadcastChannel(normalizedCode, player);
      onReady?.();
    }
  }

  // Fetch room state directly from Supabase Postgres database
  public async fetchRoomFromDatabase(roomCode: string): Promise<RoomState | null> {
    if (!supabaseClient) return null;
    try {
      const { data, error } = await supabaseClient
        .from('rooms')
        .select('state')
        .eq('room_code', roomCode.toUpperCase())
        .maybeSingle();

      if (error) {
        // Table might not exist yet if only Realtime broadcast is being used
        return null;
      }
      return data?.state ? (data.state as RoomState) : null;
    } catch {
      return null;
    }
  }

  // Persist room state to Supabase Postgres database
  public async persistRoomToDatabase(state: RoomState): Promise<void> {
    if (!supabaseClient || !state.roomCode) return;
    try {
      await supabaseClient
        .from('rooms')
        .upsert({
          room_code: state.roomCode.toUpperCase(),
          state,
          updated_at: new Date().toISOString(),
        });
    } catch (err) {
      console.warn('Postgres persistRoom error:', err);
    }
  }

  // Supabase Realtime implementation (Postgres changes + Broadcast + Presence)
  private initSupabaseChannel(roomCode: string, player: Player, onReady?: () => void) {
    if (!supabaseClient) return;

    try {
      const channelName = `arcade-room:${roomCode}`;

      this.channel = supabaseClient.channel(channelName, {
        config: {
          broadcast: { self: true },
          presence: { key: player.id },
        },
      });

      this.channel
        // Instant WebSocket broadcast sync
        .on('broadcast', { event: 'STATE_SYNC' }, (event) => {
          if (event.payload && this.onStateSyncCallback) {
            this.onStateSyncCallback(event.payload as RoomState);
          }
        })
        // Guest player intent broadcast
        .on('broadcast', { event: 'PLAYER_INTENT' }, (event) => {
          if (event.payload && this.onIntentCallback) {
            this.onIntentCallback(event.payload as PlayerIntentPayload);
          }
        })
        // Postgres change sync (if table is published to realtime)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'rooms',
            filter: `room_code=eq.${roomCode}`,
          },
          (payload) => {
            const newState = (payload.new as { state?: RoomState })?.state;
            if (newState && this.onStateSyncCallback) {
              this.onStateSyncCallback(newState);
            }
          }
        )
        // Presence tracking for player roster
        .on('presence', { event: 'sync' }, () => {
          if (!this.channel || !this.onPresenceCallback) return;
          const presenceState = this.channel.presenceState();
          const activePlayers: Partial<Player>[] = [];
          for (const key in presenceState) {
            const presences = presenceState[key] as unknown as Partial<Player>[];
            if (presences && presences.length > 0) {
              activePlayers.push(presences[0]);
            }
          }
          this.onPresenceCallback(activePlayers);
        })
        .subscribe((status) => {
          if (status === 'SUBSCRIBED' && this.channel) {
            this.channel.track({
              id: player.id,
              name: player.name,
              avatar: player.avatar,
              color: player.color,
              isHost: player.isHost,
              isAFK: player.isAFK,
            });
            onReady?.();
          }
        });
    } catch (err) {
      console.warn('Supabase initialization failed, falling back to local BroadcastChannel:', err);
      this.isLocalOnly = true;
      this.initLocalBroadcastChannel(roomCode, player);
    }
  }

  // Local BroadcastChannel fallback for zero-config multi-tab testing
  private initLocalBroadcastChannel(roomCode: string, player: Player) {
    this.isLocalOnly = true;
    const channelName = `houseparty-arcade-${roomCode}`;
    this.localChannel = new BroadcastChannel(channelName);
    this.localPlayer = player;
    this.localPresences = new Map([[player.id, player]]);
    const onPageHide = () => this.localChannel?.postMessage({ type: 'PRESENCE_LEAVE', payload: { id: player.id } });
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) this.localChannel?.postMessage({ type: 'PRESENCE_PING', payload: player });
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    this.removePageListeners = () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
    };

    this.localChannel.onmessage = (event) => {
      const { type, payload } = event.data || {};
      if ((type === 'PRESENCE_PING' || type === 'PRESENCE_PONG') && payload?.id) {
        this.localPresences.set(payload.id, payload);
        if (type === 'PRESENCE_PING') this.localChannel?.postMessage({ type: 'PRESENCE_PONG', payload: player });
        this.onPresenceCallback?.([...this.localPresences.values()]);
      } else if (type === 'PRESENCE_LEAVE' && payload?.id) {
        this.localPresences.delete(payload.id);
        this.onPresenceCallback?.([...this.localPresences.values()]);
      } else if (type === 'STATE_SYNC' && payload && this.onStateSyncCallback) {
        this.onStateSyncCallback(payload as RoomState);
      } else if (type === 'PLAYER_INTENT' && payload && this.onIntentCallback) {
        this.onIntentCallback(payload as PlayerIntentPayload);
      }
    };

    // Send initial presence ping
    this.localChannel.postMessage({
      type: 'PRESENCE_PING',
      payload: player,
    });
  }

  // Host broadcasts updated RoomState & persists to Postgres
  public broadcastState(state: RoomState) {
    if (this.channel) {
      this.channel.send({
        type: 'broadcast',
        event: 'STATE_SYNC',
        payload: state,
      });
      // Asynchronously persist to Postgres table
      this.persistRoomToDatabase(state);
    }
    if (this.localChannel) {
      this.localChannel.postMessage({
        type: 'STATE_SYNC',
        payload: state,
      });
    }
  }

  // Guest emits Intent to Host
  public sendIntent(intent: PlayerIntentPayload) {
    if (this.channel) {
      this.channel.send({
        type: 'broadcast',
        event: 'PLAYER_INTENT',
        payload: intent,
      });
    }
    if (this.localChannel) {
      this.localChannel.postMessage({
        type: 'PLAYER_INTENT',
        payload: intent,
      });
    }
  }

  public leaveRoom() {
    this.removePageListeners?.();
    this.removePageListeners = null;
    if (this.channel) {
      this.channel.unsubscribe();
      this.channel = null;
    }
    if (this.localChannel) {
      if (this.localPlayer) this.localChannel.postMessage({ type: 'PRESENCE_LEAVE', payload: { id: this.localPlayer.id } });
      this.localChannel.close();
      this.localChannel = null;
      this.localPlayer = null;
      this.localPresences.clear();
    }
  }
}

export const networkManager = new ArcadeNetworkManager();
