import React, { useState, useEffect } from 'react';
import {
  Trophy,
  Play,
  SkipForward,
  Check,
  RotateCcw,
  X,
  Medal,
  Sparkles,
  Crown,
} from 'lucide-react';
import { ActiveView, TablePlayer } from '../types/game';

export type TournamentGameId = Exclude<ActiveView, 'HOME'>;

export interface TournamentState {
  active: boolean;
  title: string;
  stages: TournamentGameId[];
  currentStageIndex: number;
  stageWinners: (string | null)[];
  pointsByPlayer: Record<string, number>;
  completed: boolean;
}

export const TOURNAMENT_GAME_LABELS: Record<TournamentGameId, { title: string; short: string }> = {
  TOMBOLA: { title: 'Tombola Napoletana 90', short: 'Tombola' },
  RISICO: { title: 'WarWorld · Conquista Mondiale', short: 'WarWorld' },
  CODICE_SEGRETO: { title: 'Codice Segreto · Agenti', short: 'Codice Segreto' },
  MASCHERA_VENEZIANA: { title: 'Maschera Veneziana', short: 'Maschera Veneziana' },
  CAROVANA_TRIVIA: { title: 'Carovana Trivia', short: 'Carovana Trivia' },
};

export const TOURNAMENT_PRESETS: {
  id: string;
  title: string;
  subtitle: string;
  stages: TournamentGameId[];
}[] = [
  {
    id: 'classica',
    title: 'Classica Serata Italiana (3 Tappe)',
    subtitle: 'Tombola → WarWorld → Carovana Trivia',
    stages: ['TOMBOLA', 'RISICO', 'CAROVANA_TRIVIA'],
  },
  {
    id: 'party_bluff',
    title: 'Party, Parole & Bluff (3 Tappe)',
    subtitle: 'Codice Segreto → Maschera Veneziana → Carovana Trivia',
    stages: ['CODICE_SEGRETO', 'MASCHERA_VENEZIANA', 'CAROVANA_TRIVIA'],
  },
  {
    id: 'gran_slam',
    title: 'Gran Slam Tavolo Sociale (5 Tappe)',
    subtitle: 'Tutti e 5 i giochi in scaletta con medagliere completo',
    stages: ['TOMBOLA', 'CODICE_SEGRETO', 'MASCHERA_VENEZIANA', 'CAROVANA_TRIVIA', 'RISICO'],
  },
];

interface TournamentTopBannerProps {
  tournament: TournamentState;
  players: TablePlayer[];
  canControl: boolean;
  onOpenModal: () => void;
  onAdvanceStage: () => void;
}

export const TournamentTopBanner: React.FC<TournamentTopBannerProps> = ({
  tournament,
  players,
  canControl,
  onOpenModal,
  onAdvanceStage,
}) => {
  if (!tournament.active) return null;

  const currentGameId = tournament.stages[tournament.currentStageIndex] || tournament.stages[0];
  const currentStageWinnerId = tournament.stageWinners[tournament.currentStageIndex];
  const currentStageWinner = players.find((p) => p.id === currentStageWinnerId);
  const hasNextStage = tournament.currentStageIndex < tournament.stages.length - 1;

  // Compute leader
  const sorted = [...players].sort(
    (a, b) => (tournament.pointsByPlayer[b.id] ?? 0) - (tournament.pointsByPlayer[a.id] ?? 0)
  );
  const leader = sorted[0];
  const leaderPts = leader ? tournament.pointsByPlayer[leader.id] ?? 0 : 0;

  return (
    <div className="bg-amber-950/60 border-b border-amber-500/40 px-3 sm:px-6 py-1.5">
      <div className="max-w-[1360px] mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="truncate text-stone-200">
            <strong className="text-amber-300">
              {tournament.completed
                ? 'Torneo Concluso!'
                : `Tappa ${tournament.currentStageIndex + 1}/${tournament.stages.length}: ${
                    TOURNAMENT_GAME_LABELS[currentGameId]?.short
                  }`}
            </strong>
            {currentStageWinner && !tournament.completed && (
              <span className="text-emerald-300">
                {' '}· Vinta da {currentStageWinner.name}
              </span>
            )}
            {leader && leaderPts > 0 && (
              <span className="hidden sm:inline text-stone-300">
                {' '}· 1° {leader.name} ({leaderPts} pt)
              </span>
            )}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenModal}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-900/90 hover:bg-stone-800 border border-amber-500/40 text-amber-200 font-semibold text-[11px] cursor-pointer"
          >
            <Medal className="w-3.5 h-3.5 text-amber-400" />
            <span>Classifica</span>
          </button>

          {canControl && currentStageWinnerId && hasNextStage && !tournament.completed && (
            <button
              type="button"
              onClick={onAdvanceStage}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg brass-plaque font-bold text-[11px] cursor-pointer"
            >
              <span>Prossima Tappa</span>
              <SkipForward className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface TournamentModalProps {
  isOpen: boolean;
  onClose: () => void;
  tournament: TournamentState | null;
  players: TablePlayer[];
  canControl: boolean;
  onStartTournament: (title: string, stages: TournamentGameId[]) => void;
  onLaunchStage: (stageIndex: number) => void;
  onEndTournament: () => void;
}

export const TournamentModal: React.FC<TournamentModalProps> = ({
  isOpen,
  onClose,
  tournament,
  players,
  canControl,
  onStartTournament,
  onLaunchStage,
  onEndTournament,
}) => {
  const [selectedPresetId, setSelectedPresetId] = useState<string>('classica');

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isActive = Boolean(tournament && tournament.active);

  const standings = [...players]
    .map((p) => {
      const pts = tournament?.pointsByPlayer[p.id] ?? 0;
      const stageWinsCount =
        tournament?.stageWinners.filter((wId) => wId === p.id).length ?? 0;
      return {
        player: p,
        points: pts,
        stageWinsCount,
      };
    })
    .sort((a, b) => b.points - a.points || b.stageWinsCount - a.stageWinsCount);

  const chosenPreset =
    TOURNAMENT_PRESETS.find((pr) => pr.id === selectedPresetId) || TOURNAMENT_PRESETS[0];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Torneo Serata Multi-Gioco"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up w-full sm:max-w-xl max-h-[90vh] rounded-t-3xl sm:rounded-2xl bg-[#16201a] border-t sm:border border-stone-700 shadow-2xl flex flex-col overflow-hidden pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-11 h-1.5 bg-stone-600/80 rounded-full mx-auto mt-2.5 sm:hidden shrink-0" />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-stone-800 bg-[#101814] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl brass-plaque flex items-center justify-center shrink-0">
              <Trophy className="w-4 h-4 text-stone-950" />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-mono-num text-amber-400">
                {isActive ? tournament?.title : 'Classifica Multi-Gioco · Punti & Podio'}
              </div>
              <h3 className="text-base sm:text-lg font-display font-bold text-stone-100 truncate">
                Torneo Serata
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3 min-h-[38px] rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-semibold text-stone-200 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
            <span>Chiudi</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-5">
          {!isActive ? (
            <div className="space-y-4">
              <p className="text-xs sm:text-sm text-stone-300 leading-relaxed">
                Scegli una scaletta di giochi consecutivi per la serata: ogni vittoria di tappa assegna <strong className="text-amber-300">+3 punti Oro</strong> (e <strong className="text-stone-200">+1 punto presenza</strong> agli altri partecipanti) nel medagliere unico.
              </p>

              <div className="space-y-2.5">
                {TOURNAMENT_PRESETS.map((preset) => {
                  const selected = preset.id === selectedPresetId;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setSelectedPresetId(preset.id)}
                      className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                        selected
                          ? 'bg-amber-950/35 border-amber-400 ring-1 ring-amber-400/50'
                          : 'bg-[#101814] border-stone-800 hover:border-stone-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-display font-bold text-stone-100">
                          {preset.title}
                        </span>
                        <span className="text-[11px] font-mono-num text-amber-300 font-semibold">
                          {preset.stages.length} giochi
                        </span>
                      </div>
                      <p className="text-xs text-stone-400 mt-1">{preset.subtitle}</p>
                    </button>
                  );
                })}
              </div>

              {canControl ? (
                <button
                  type="button"
                  onClick={() => {
                    onStartTournament(chosenPreset.title, chosenPreset.stages);
                    onClose();
                  }}
                  className="w-full flex items-center justify-center gap-2 min-h-[46px] py-3 px-4 rounded-xl brass-plaque hover:brightness-110 font-bold text-sm cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Inizia {chosenPreset.title}</span>
                </button>
              ) : (
                <div className="p-3 rounded-xl bg-[#101814] border border-stone-800 text-xs text-stone-400 text-center">
                  Solo l’organizzatore della stanza online può avviare un nuovo Torneo Serata.
                </div>
              )}
            </div>
          ) : (
            tournament && (
              <div className="space-y-5">
                {/* 1. Medagliere & Podio */}
                <div className="rounded-xl bg-[#101814] border border-amber-500/40 p-3.5 sm:p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-display font-bold text-amber-300 flex items-center gap-1.5">
                      <Crown className="w-4 h-4 text-amber-400" />
                      <span>Medagliere Serata</span>
                    </span>
                    <span className="text-[11px] font-mono-num text-stone-400">
                      +3 pt Vittoria · +1 pt Tappa
                    </span>
                  </div>

                  <div className="divide-y divide-stone-800/80">
                    {standings.map((row, idx) => {
                      const medalColor =
                        idx === 0
                          ? 'bg-amber-400 text-stone-950'
                          : idx === 1
                          ? 'bg-stone-300 text-stone-950'
                          : idx === 2
                          ? 'bg-amber-700 text-amber-100'
                          : 'bg-stone-800 text-stone-300';
                      return (
                        <div
                          key={row.player.id}
                          className="flex items-center justify-between py-2.5 first:pt-0 last:pb-0 gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-7 h-7 rounded-lg font-mono-num font-extrabold text-xs flex items-center justify-center shrink-0 ${medalColor}`}
                            >
                              {idx + 1}°
                            </span>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-stone-100 truncate">
                                {row.player.name}
                              </div>
                              <div className="text-[11px] text-stone-400">
                                {row.stageWinsCount}{' '}
                                {row.stageWinsCount === 1 ? 'tappa vinta' : 'tappe vinte'}
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span className="text-base font-mono-num font-extrabold text-amber-300">
                              {row.points}
                            </span>
                            <span className="text-xs text-stone-400 ml-1">pt</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Scaletta Tappe del Torneo */}
                <div className="space-y-2">
                  <div className="text-xs font-display font-bold text-stone-200">
                    Scaletta delle Tappe ({tournament.currentStageIndex + 1} di{' '}
                    {tournament.stages.length})
                  </div>

                  <div className="space-y-2">
                    {tournament.stages.map((gameId, sIdx) => {
                      const isCurrent = sIdx === tournament.currentStageIndex && !tournament.completed;
                      const winnerId = tournament.stageWinners[sIdx];
                      const winnerPlayer = players.find((p) => p.id === winnerId);

                      return (
                        <div
                          key={`${gameId}-${sIdx}`}
                          className={`flex items-center justify-between gap-3 p-3 rounded-xl border ${
                            isCurrent
                              ? 'bg-amber-950/35 border-amber-400'
                              : winnerId
                              ? 'bg-emerald-950/25 border-emerald-700/50'
                              : 'bg-[#101814] border-stone-800'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-md font-mono-num text-xs font-bold flex items-center justify-center shrink-0 ${
                                winnerId
                                  ? 'bg-emerald-600 text-white'
                                  : isCurrent
                                  ? 'bg-amber-500 text-stone-950'
                                  : 'bg-stone-800 text-stone-400'
                              }`}
                            >
                              {winnerId ? <Check className="w-3.5 h-3.5" /> : sIdx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs sm:text-sm font-semibold text-stone-100 truncate">
                                {TOURNAMENT_GAME_LABELS[gameId]?.title}
                              </div>
                              <div className="text-[11px] text-stone-400">
                                {winnerPlayer
                                  ? `Vincitore: ${winnerPlayer.name} (+3 pt)`
                                  : isCurrent
                                  ? 'Tappa in corso'
                                  : 'In programma'}
                              </div>
                            </div>
                          </div>

                          {canControl && (
                            <button
                              type="button"
                              onClick={() => {
                                onLaunchStage(sIdx);
                                onClose();
                              }}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer ${
                                isCurrent
                                  ? 'bg-amber-500 text-stone-950 font-bold'
                                  : 'bg-stone-800 hover:bg-stone-700 text-stone-200'
                              }`}
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>{isCurrent ? 'Gioca' : 'Apri'}</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Controlli Torneo */}
                {canControl && (
                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-stone-800">
                    <button
                      type="button"
                      onClick={onEndTournament}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-red-950/60 border border-stone-700 text-xs font-medium text-stone-300 hover:text-red-200 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Termina / Nuovo Torneo</span>
                    </button>

                    {tournament.currentStageIndex < tournament.stages.length - 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          onLaunchStage(tournament.currentStageIndex + 1);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl brass-plaque text-xs font-bold cursor-pointer"
                      >
                        <span>Passa a Tappa {tournament.currentStageIndex + 2}</span>
                        <SkipForward className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};
