import React, { useMemo } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  Layers,
  Trophy,
  Sparkles,
  Check,
  ShieldAlert,
} from 'lucide-react';
import { TablePlayer } from '../types/game';
import {
  CONTINENTS,
  CardSymbol,
  TERRITORY_CARD_MAP,
  evaluateTrisCombination,
  findBestTrisInHand,
} from '../data/risikoData';

interface RisikoPrivateDeskProps {
  viewerPlayer: TablePlayer | null;
  isOnline: boolean;
  isMyTurn: boolean;
  canTradeTrisNow: boolean;
  mustTradeTris: boolean;
  handCardIds: string[];
  ownedTerritoryIds: Set<string>;
  selectedCardIds: string[];
  onToggleSelectCard: (cardId: string) => void;
  onSelectCardSet: (cardIds: string[]) => void;
  onPlayTris: (cardIds: string[]) => void;
  deckRemaining: number;
  discardCount: number;
  conqueredThisTurn: boolean;
  // Secret Objective (strictly for viewerPlayer)
  objectiveTitle: string;
  objectiveDescription: string;
  objectiveProgress: string;
  objectiveFulfilled: boolean;
  objectiveFallback24: boolean;
  isRevealed: boolean;
  onToggleReveal: () => void;
  onClaimObjectiveVictory: () => void;
  hasWinner: boolean;
}

const UnitEmblemSvg: React.FC<{ symbol: CardSymbol }> = ({ symbol }) => {
  if (symbol === 'CANNONE') {
    return (
      <svg viewBox="0 0 40 28" className="w-9 h-6 text-[#3b2511]" fill="currentColor" aria-hidden="true">
        <path d="M 6 12 L 26 7 L 28 13 L 10 18 Z" />
        <circle cx="15" cy="19" r="5.5" fill="none" stroke="currentColor" strokeWidth="2.4" />
        <circle cx="15" cy="19" r="1.6" />
        <path d="M 20 19 L 33 23 L 31 25 L 18 21 Z" />
      </svg>
    );
  }
  if (symbol === 'FANTE') {
    return (
      <svg viewBox="0 0 40 28" className="w-9 h-6 text-[#3b2511]" fill="currentColor" aria-hidden="true">
        <circle cx="20" cy="6.5" r="3.2" />
        <path d="M 15 11 L 25 11 L 26 20 L 23 20 L 22.5 26 L 17.5 26 L 17 20 L 14 20 Z" />
        <path d="M 27 5 L 29 5 L 26 24 L 24.5 24 Z" opacity="0.85" />
      </svg>
    );
  }
  if (symbol === 'CAVALIERE') {
    return (
      <svg viewBox="0 0 40 28" className="w-9 h-6 text-[#3b2511]" fill="currentColor" aria-hidden="true">
        <path d="M 12 24 L 14 14 L 18 11 L 20 6 L 26 5 L 29 9 L 25 12 L 26 17 L 31 19 L 29 24 L 25 24 L 24 19 L 18 19 L 16 24 Z" />
      </svg>
    );
  }
  // JOLLY
  return (
    <svg viewBox="0 0 40 28" className="w-9 h-6 text-amber-800" fill="currentColor" aria-hidden="true">
      <polygon points="20,2 24.5,10.5 34,11.5 27,18 28.8,27 20,22.2 11.2,27 13,18 6,11.5 15.5,10.5" />
    </svg>
  );
};

const SYMBOL_LABELS: Record<CardSymbol, string> = {
  CANNONE: 'Cannone',
  FANTE: 'Fante',
  CAVALIERE: 'Cavaliere',
  JOLLY: 'Jolly (Tutti)',
};

export const RisikoPrivateDesk: React.FC<RisikoPrivateDeskProps> = ({
  viewerPlayer,
  isOnline,
  isMyTurn,
  canTradeTrisNow,
  mustTradeTris,
  handCardIds,
  ownedTerritoryIds,
  selectedCardIds,
  onToggleSelectCard,
  onSelectCardSet,
  onPlayTris,
  deckRemaining,
  discardCount,
  conqueredThisTurn,
  objectiveTitle,
  objectiveDescription,
  objectiveProgress,
  objectiveFulfilled,
  objectiveFallback24,
  isRevealed,
  onToggleReveal,
  onClaimObjectiveVictory,
  hasWinner,
}) => {
  const evaluation = useMemo(
    () => evaluateTrisCombination(selectedCardIds, ownedTerritoryIds),
    [selectedCardIds, ownedTerritoryIds]
  );

  const bestAutoTris = useMemo(
    () => findBestTrisInHand(handCardIds, ownedTerritoryIds),
    [handCardIds, ownedTerritoryIds]
  );

  return (
    <div className="rounded-xl bg-[#161c18] border border-stone-800 p-3 sm:p-4 space-y-3 sm:space-y-4">
      {/* Header + Mazzo Status */}
      <div className="flex items-center justify-between gap-2 pb-2.5 sm:pb-3 border-b border-stone-800">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-display font-bold text-stone-100 truncate">
              Carte Segrete{viewerPlayer ? ` · ${viewerPlayer.name}` : ''}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone-400 mt-0.5">
            <span className="font-mono-num text-amber-300/90 font-semibold">
              {handCardIds.length} in mano
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">Mazzo {deckRemaining}/44</span>
            <span className="hidden sm:inline" aria-hidden="true">·</span>
            <span className="hidden sm:inline font-mono-num">Scarti {discardCount}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleReveal}
          className="inline-flex items-center gap-1.5 px-3 min-h-[38px] sm:min-h-0 py-1.5 rounded-lg bg-stone-900 border border-stone-700 hover:border-amber-500/60 text-xs font-medium text-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          <span>{isRevealed ? 'Copri' : 'Scopri'}</span>
        </button>
      </div>

      {/* Avviso Obiettivo Completato (visibile solo al titolare!) */}
      {objectiveFulfilled && !hasWinner && (
        <div className="rounded-xl bg-amber-500/15 border border-amber-400/70 p-3 sm:p-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
              <Trophy className="w-4 h-4" />
              <span>OBIETTIVO SEGRETO COMPLETATO!</span>
            </div>
            <p className="text-xs text-stone-200">
              Rivelalo sul tavolo per vincere subito la partita!
            </p>
          </div>
          <button
            type="button"
            onClick={onClaimObjectiveVictory}
            className="w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-lg brass-plaque text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Rivela Obiettivo e Vinci!
          </button>
        </div>
      )}

      {/* Privacy Curtain when hidden: ultra-compact bar on mobile, full deck visual on sm+ */}
      {!isRevealed ? (
        <div className="rounded-xl bg-[#111512] border border-stone-800/90 p-3 sm:p-5 text-center space-y-2.5 sm:space-y-3">
          <div className="hidden sm:flex items-center justify-center gap-4">
            <div className="w-14 h-20 rounded-lg bg-[#241b13] border-2 border-[#7c5933] flex flex-col items-center justify-center text-[#d4a349] shadow-md">
              <Layers className="w-5 h-5" />
              <span className="text-[9px] font-bold mt-1">OBIETTIVO</span>
            </div>
            <div className="w-14 h-20 rounded-lg bg-[#241b13] border-2 border-[#7c5933] flex flex-col items-center justify-center text-[#d4a349] shadow-md">
              <span className="text-base font-mono-num font-bold">{handCardIds.length}</span>
              <span className="text-[9px] font-bold">CARTE</span>
            </div>
          </div>
          <p className="text-[11px] sm:text-xs text-stone-400 max-w-md mx-auto">
            Obiettivo segreto e {handCardIds.length} {handCardIds.length === 1 ? 'carta coperta' : 'carte coperte'} anti-sbirciata.
          </p>
          <button
            type="button"
            onClick={onToggleReveal}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg brass-plaque text-xs font-bold cursor-pointer active:scale-[0.98] transition-transform"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Scopri Obiettivo e Carte ({handCardIds.length})</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4 animate-card-reveal">
          {/* 1. Carta Obiettivo Segreto (Mazzo 14 Obiettivi Ufficiali) */}
          <div className="rounded-xl bg-gradient-to-br from-[#f2e4c4] to-[#e1cb9c] text-[#28180a] border-2 border-[#78532a] p-3.5 shadow-md space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#78532a]/30 pb-2">
              <span className="text-[11px] font-mono-num font-bold tracking-wider text-[#6e3a12]">
                CARTA OBIETTIVO SEGRETO · MAZZO UFFICIALE (14)
              </span>
              <span className="text-[11px] font-mono-num font-bold text-[#3f2510]">
                {objectiveProgress}
              </span>
            </div>
            <div className="font-display font-bold text-base text-[#231206]">
              {objectiveTitle}
            </div>
            <p className="text-xs text-[#422a14] leading-relaxed">
              {objectiveDescription}
            </p>
            {objectiveFallback24 && (
              <div className="text-[11px] font-semibold text-[#8c2318]">
                Regola di ripiego attiva: il colore bersaglio non è più eliminabile da te, quindi vinci conquistando 24 territori.
              </div>
            )}
          </div>

          {/* 2. Mano Privata Carte Territorio & Scambio Tris */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-stone-200">
                Mano Carte Territorio ({handCardIds.length})
                {conqueredThisTurn && isMyTurn && (
                  <span className="ml-2 text-emerald-400 font-normal">
                    · +1 carta in pesca a fine turno
                  </span>
                )}
              </div>

              {canTradeTrisNow && bestAutoTris && (
                <button
                  type="button"
                  onClick={() => onSelectCardSet(bestAutoTris.cardIds)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300 hover:text-amber-200 underline underline-offset-2 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Seleziona miglior tris (+{bestAutoTris.evaluation.totalBonus})</span>
                </button>
              )}
            </div>

            {mustTradeTris && isMyTurn && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-950/60 border border-amber-500/60 text-xs text-amber-200">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Hai {handCardIds.length} carte: per regolamento ufficiale devi giocare un Tris prima di attaccare!
                </span>
              </div>
            )}

            {handCardIds.length === 0 ? (
              <div className="rounded-lg bg-[#111512] border border-stone-800 px-3.5 py-4 text-center text-xs text-stone-400">
                Nessuna carta territorio in mano. Conquista almeno 1 territorio durante il tuo turno per pescarne una dal mazzo!
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {handCardIds.map((cardId) => {
                  const card = TERRITORY_CARD_MAP[cardId];
                  if (!card) return null;
                  const isSelected = selectedCardIds.includes(cardId);
                  const isOwned = Boolean(card.territoryId && ownedTerritoryIds.has(card.territoryId));
                  const contColor = card.continent ? CONTINENTS[card.continent].fill : '#f5d08a';

                  return (
                    <button
                      key={cardId}
                      type="button"
                      disabled={!canTradeTrisNow}
                      onClick={() => onToggleSelectCard(cardId)}
                      className={`relative text-left rounded-lg p-2.5 border-2 transition-all flex flex-col justify-between min-h-[104px] ${
                        isSelected
                          ? 'bg-[#faf0d7] text-[#1f1308] border-amber-400 -translate-y-0.5 shadow-lg'
                          : 'bg-[#eee0be] text-[#28180a] border-[#8b6639] hover:border-amber-400'
                      } ${canTradeTrisNow ? 'cursor-pointer' : 'opacity-90 cursor-default'}`}
                    >
                      <div
                        className="h-1.5 w-full rounded-sm mb-1.5"
                        style={{ backgroundColor: contColor }}
                      />
                      <div className="flex items-start justify-between gap-1">
                        <span className="text-[11px] font-bold leading-tight line-clamp-2">
                          {card.title}
                        </span>
                        {isSelected && (
                          <span className="w-4 h-4 rounded-full bg-amber-600 text-white flex items-center justify-center shrink-0">
                            <Check className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>

                      <div className="my-1.5 flex items-center justify-center">
                        <UnitEmblemSvg symbol={card.symbol} />
                      </div>

                      <div className="flex items-center justify-between text-[10px] font-semibold border-t border-[#8b6639]/30 pt-1">
                        <span>{SYMBOL_LABELS[card.symbol]}</span>
                        {isOwned && (
                          <span className="font-mono-num text-emerald-800 font-extrabold">
                            +2
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Azione Gioca Tris */}
            {canTradeTrisNow && handCardIds.length >= 3 && (
              <div className="rounded-lg bg-[#111512] border border-stone-800 p-3 space-y-2">
                <div className="text-xs text-stone-300 flex flex-wrap items-center justify-between gap-1">
                  <span>{evaluation.label}</span>
                  {evaluation.valid && (
                    <span className="font-mono-num font-bold text-amber-300">
                      +{evaluation.totalBonus} armate
                      {evaluation.ownedBonus > 0 ? ` (incl. +${evaluation.ownedBonus} terr.)` : ''}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={!evaluation.valid}
                  onClick={() => onPlayTris(selectedCardIds)}
                  className="w-full min-h-[44px] py-2.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 active:scale-[0.98] disabled:opacity-40 text-stone-950 font-bold text-xs transition-all cursor-pointer"
                >
                  {evaluation.valid
                    ? `Gioca Tris Selezionato (+${evaluation.totalBonus} armate)`
                    : 'Seleziona 3 carte valide per il Tris'}
                </button>
                <div className="text-[10px] text-stone-400 flex flex-wrap gap-x-2.5 gap-y-0.5 font-mono-num">
                  <span>3 Cannoni +4</span>
                  <span>3 Fanti +6</span>
                  <span>3 Cavalieri +8</span>
                  <span>3 Diversi +10</span>
                  <span>Jolly+2 Uguali +12</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
