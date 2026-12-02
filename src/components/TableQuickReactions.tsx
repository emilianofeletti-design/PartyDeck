import React, { useState, useEffect, useRef } from 'react';
import { MessageSquareHeart, X } from 'lucide-react';
import { TablePlayer } from '../types/game';
import { tabletopSound } from '../utils/soundEffects';

export interface TableReactionPayload {
  id: string;
  senderId: string;
  senderName: string;
  emoji: string;
  text: string;
  ts: number;
}

export const QUICK_REACTIONS: { emoji: string; text: string }[] = [
  { emoji: '🔥', text: 'Bella mossa!' },
  { emoji: '🍀', text: 'Che fortuna!' },
  { emoji: '⏳', text: 'Sbrigati!' },
  { emoji: '🎭', text: 'Puro Bluff!' },
  { emoji: '🎉', text: 'Evviva!' },
  { emoji: '🤝', text: 'Bella partita!' },
];

const CPU_REPLY_POOL: { emoji: string; text: string }[] = [
  { emoji: '😎', text: 'Vedremo alla prossima mossa!' },
  { emoji: '🎲', text: 'Il tavolo gira sempre!' },
  { emoji: '🔥', text: 'Partita combattuta!' },
  { emoji: '🎭', text: 'Non svelo la mia strategia!' },
  { emoji: '🍀', text: 'La fortuna aiuta gli audaci!' },
];

interface TableQuickReactionsProps {
  players: TablePlayer[];
  myPlayerId: string;
  myPlayerName: string;
  isOnline: boolean;
  remoteReaction?: TableReactionPayload | null;
  onBroadcastReaction?: (reaction: TableReactionPayload) => Promise<void>;
}

export const TableQuickReactions: React.FC<TableQuickReactionsProps> = ({
  players,
  myPlayerId,
  myPlayerName,
  isOnline,
  remoteReaction,
  onBroadcastReaction,
}) => {
  const [trayOpen, setTrayOpen] = useState<boolean>(false);
  const [activeBubble, setActiveBubble] = useState<TableReactionPayload | null>(null);
  const [cooldown, setCooldown] = useState<boolean>(false);
  const lastSeenReactionIdRef = useRef<string>('');
  const bubbleTimeoutRef = useRef<number | null>(null);
  const cpuReplyTimeoutRef = useRef<number | null>(null);

  const triggerBubble = (reaction: TableReactionPayload) => {
    setActiveBubble(reaction);
    tabletopSound.playReactionPop();
    if (bubbleTimeoutRef.current) {
      window.clearTimeout(bubbleTimeoutRef.current);
    }
    bubbleTimeoutRef.current = window.setTimeout(() => {
      setActiveBubble((curr) => (curr?.id === reaction.id ? null : curr));
    }, 3200);
  };

  // Listen for incoming remote reactions in Online Rooms
  useEffect(() => {
    if (!remoteReaction || !remoteReaction.id) return;
    if (remoteReaction.id === lastSeenReactionIdRef.current) return;
    // Ignore stale reactions older than 12 seconds on initial room load
    if (Date.now() - remoteReaction.ts > 12000 && lastSeenReactionIdRef.current === '') {
      lastSeenReactionIdRef.current = remoteReaction.id;
      return;
    }
    lastSeenReactionIdRef.current = remoteReaction.id;
    triggerBubble(remoteReaction);
  }, [remoteReaction]);

  useEffect(() => {
    return () => {
      if (bubbleTimeoutRef.current) window.clearTimeout(bubbleTimeoutRef.current);
      if (cpuReplyTimeoutRef.current) window.clearTimeout(cpuReplyTimeoutRef.current);
    };
  }, []);

  const handleSendReaction = async (item: { emoji: string; text: string }) => {
    if (cooldown) return;
    setCooldown(true);
    setTrayOpen(false);
    window.setTimeout(() => setCooldown(false), 1200);

    const payload: TableReactionPayload = {
      id: `rx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      senderId: myPlayerId,
      senderName: myPlayerName || 'Giocatore',
      emoji: item.emoji,
      text: item.text,
      ts: Date.now(),
    };

    lastSeenReactionIdRef.current = payload.id;
    triggerBubble(payload);

    if (isOnline && onBroadcastReaction) {
      await onBroadcastReaction(payload);
    } else if (!isOnline) {
      // In local mode, a random CPU opponent playfully reacts back 1.4s later
      const bots = players.filter((p) => p.isBot);
      if (bots.length > 0) {
        if (cpuReplyTimeoutRef.current) window.clearTimeout(cpuReplyTimeoutRef.current);
        cpuReplyTimeoutRef.current = window.setTimeout(() => {
          const bot = bots[Math.floor(Math.random() * bots.length)];
          const reply = CPU_REPLY_POOL[Math.floor(Math.random() * CPU_REPLY_POOL.length)];
          triggerBubble({
            id: `rx-cpu-${Date.now()}`,
            senderId: bot.id,
            senderName: bot.name,
            emoji: reply.emoji,
            text: reply.text,
            ts: Date.now(),
          });
        }, 1450);
      }
    }
  };

  return (
    <>
      {/* Floating Speech Bubble Toast at Top Center */}
      {activeBubble && (
        <div
          className="fixed top-14 sm:top-16 left-1/2 -translate-x-1/2 z-50 pointer-events-none px-3 w-full max-w-sm flex justify-center"
          role="status"
          aria-live="polite"
        >
          <div className="animate-prize-pop pointer-events-auto inline-flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-[#16201a]/95 border-2 border-amber-400/80 shadow-[0_10px_30px_rgba(0,0,0,0.65)] text-xs sm:text-sm">
            <span className="text-xl leading-none shrink-0" aria-hidden="true">
              {activeBubble.emoji}
            </span>
            <div className="min-w-0">
              <span className="font-bold text-amber-300">{activeBubble.senderName}: </span>
              <span className="font-semibold text-stone-100">{activeBubble.text}</span>
            </div>
          </div>
        </div>
      )}

      {/* Floating Bottom-Right Quick Reactions Trigger & Popover Tray */}
      <div className="fixed bottom-3 right-3 sm:bottom-5 sm:right-5 z-40 flex flex-col items-end gap-2">
        {trayOpen && (
          <div className="animate-sheet-up w-64 sm:w-72 rounded-2xl bg-[#16201a]/95 backdrop-blur-md border border-amber-500/50 shadow-2xl p-2.5 space-y-2">
            <div className="flex items-center justify-between px-1 pb-1 border-b border-stone-800">
              <span className="text-[11px] font-display font-bold text-amber-300">
                Reazioni da Tavolo
              </span>
              <button
                type="button"
                onClick={() => setTrayOpen(false)}
                className="p-1 rounded-lg text-stone-400 hover:text-stone-100 cursor-pointer"
                aria-label="Chiudi reazioni"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {QUICK_REACTIONS.map((item) => (
                <button
                  key={item.text}
                  type="button"
                  disabled={cooldown}
                  onClick={() => void handleSendReaction(item)}
                  className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#101814] hover:bg-stone-800 active:scale-95 border border-stone-800 hover:border-amber-500/50 text-left text-xs text-stone-100 transition-all cursor-pointer disabled:opacity-45"
                >
                  <span className="text-base leading-none shrink-0">{item.emoji}</span>
                  <span className="font-medium truncate">{item.text}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setTrayOpen((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 px-3.5 min-h-[42px] rounded-full shadow-[0_6px_20px_rgba(0,0,0,0.6)] border text-xs font-semibold transition-all active:scale-95 cursor-pointer ${
            trayOpen
              ? 'brass-plaque font-bold'
              : 'bg-[#16201a]/95 hover:bg-stone-800 border-amber-500/50 text-amber-200'
          }`}
          aria-label="Apri reazioni rapide da tavolo"
          aria-expanded={trayOpen}
        >
          <MessageSquareHeart className="w-4 h-4 text-amber-400 shrink-0" />
          <span>Reazioni</span>
        </button>
      </div>
    </>
  );
};
