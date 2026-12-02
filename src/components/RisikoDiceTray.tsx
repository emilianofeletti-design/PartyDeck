import React, { useState, useEffect } from 'react';
import { Dices, Swords, Shield, ArrowRight, Check, Zap } from 'lucide-react';
import { DiceCombatResult } from '../data/risikoData';

interface PendingConquestInfo {
  fromId: string;
  toId: string;
  fromName: string;
  toName: string;
  minArmies: number;
  maxArmies: number;
}

interface RisikoDiceTrayProps {
  canAttackNow: boolean;
  sourceName: string | null;
  targetName: string | null;
  sourceArmies: number;
  targetArmies: number;
  chosenAttackDice: number;
  onChangeAttackDice: (count: number) => void;
  isRolling: boolean;
  onRollAttack: () => void;
  onBlitzAttack?: () => void;
  lastCombat: DiceCombatResult | null;
  combatSeq: number;
  pendingConquest: PendingConquestInfo | null;
  isMyTurn: boolean;
  onConfirmConquestMove: (armiesToMove: number) => void;
  onCancelSelection?: () => void;
}

const PIPS_BY_VALUE: Record<number, [number, number][]> = {
  1: [[18, 18]],
  2: [[10, 10], [26, 26]],
  3: [[10, 10], [18, 18], [26, 26]],
  4: [[10, 10], [26, 10], [10, 26], [26, 26]],
  5: [[10, 10], [26, 10], [18, 18], [10, 26], [26, 26]],
  6: [[10, 9], [26, 9], [10, 18], [26, 18], [10, 27], [26, 27]],
};

export const RisikoDie3D: React.FC<{
  value: number;
  side: 'ATTACK' | 'DEFENSE';
  rolling?: boolean;
  outcome?: 'WIN' | 'LOSE' | 'NONE';
  animKey?: string | number;
}> = ({ value, side, rolling = false, outcome = 'NONE', animKey }) => {
  const pips = PIPS_BY_VALUE[value] || PIPS_BY_VALUE[1];
  const isAtk = side === 'ATTACK';
  const gradId = `risiko-die-${side}-${animKey ?? 'base'}`;

  const ringClass =
    outcome === 'WIN'
      ? 'ring-2 ring-amber-400/90 rounded-lg'
      : outcome === 'LOSE'
      ? 'opacity-65'
      : '';

  return (
    <div className={`relative inline-flex items-center justify-center ${ringClass}`}>
      <svg
        key={animKey}
        viewBox="0 0 36 36"
        className={`w-11 h-11 shrink-0 drop-shadow-[0_5px_8px_rgba(0,0,0,0.65)] ${
          rolling ? 'animate-dice-roll-loop' : 'animate-dice-tumble'
        }`}
        aria-label={`Dado ${isAtk ? 'Rosso Attacco' : 'Blu Difesa'} valore ${value}`}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={isAtk ? '#ef4444' : '#3b82f6'} />
            <stop offset="60%" stopColor={isAtk ? '#b91c1c' : '#1d4ed8'} />
            <stop offset="100%" stopColor={isAtk ? '#7f1d1d' : '#1e3a8a'} />
          </linearGradient>
        </defs>
        <rect
          x="2"
          y="2"
          width="32"
          height="32"
          rx="7"
          fill={`url(#${gradId})`}
          stroke={isAtk ? '#fca5a5' : '#93c5fd'}
          strokeWidth="1.6"
        />
        <path
          d="M 6 5.5 L 30 5.5"
          stroke="rgba(255,255,255,0.42)"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
        {pips.map(([cx, cy], idx) => (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r="2.7"
            fill={isAtk ? '#fef2f2' : '#eff6ff'}
            stroke="rgba(0,0,0,0.35)"
            strokeWidth="0.6"
          />
        ))}
      </svg>
    </div>
  );
};

export const RisikoDiceTray: React.FC<RisikoDiceTrayProps> = ({
  canAttackNow,
  sourceName,
  targetName,
  sourceArmies,
  targetArmies,
  chosenAttackDice,
  onChangeAttackDice,
  isRolling,
  onRollAttack,
  onBlitzAttack,
  lastCombat,
  combatSeq,
  pendingConquest,
  isMyTurn,
  onConfirmConquestMove,
  onCancelSelection,
}) => {
  const [rollingFaces, setRollingFaces] = useState<{ atk: number[]; def: number[] }>({
    atk: [6, 4, 2],
    def: [5, 3, 1],
  });
  const [moveCount, setMoveCount] = useState<number>(pendingConquest?.minArmies ?? 1);

  useEffect(() => {
    if (pendingConquest) {
      setMoveCount(pendingConquest.maxArmies);
    }
  }, [pendingConquest]);

  const maxAttackDice = Math.max(0, Math.min(3, sourceArmies - 1));
  const defenseDiceCount = Math.max(0, Math.min(3, targetArmies));

  useEffect(() => {
    if (!isRolling) return;
    const interval = setInterval(() => {
      setRollingFaces({
        atk: Array.from({ length: Math.max(1, chosenAttackDice) }, () => Math.floor(Math.random() * 6) + 1),
        def: Array.from({ length: Math.max(1, defenseDiceCount) }, () => Math.floor(Math.random() * 6) + 1),
      });
    }, 85);
    return () => clearInterval(interval);
  }, [isRolling, chosenAttackDice, defenseDiceCount]);

  return (
    <div className="rounded-xl bg-[#161c18] border border-stone-800 p-4 space-y-4">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-stone-800">
        <div className="flex items-center gap-2">
          <Dices className="w-4 h-4 text-amber-400" />
          <h2 className="text-base font-display font-bold text-stone-100">
            Vassoio Dadi · 3 vs 3
          </h2>
        </div>
        <span className="text-[11px] text-stone-400">
          Parità vince la Difesa
        </span>
      </div>

      {/* Avanzata Post-Conquista Obbligatoria */}
      {pendingConquest && isMyTurn ? (
        <div className="rounded-lg bg-emerald-950/40 border border-emerald-600/50 p-3.5 space-y-3">
          <div>
            <div className="text-xs font-semibold text-emerald-300">
              Territorio Conquistato: {pendingConquest.toName}!
            </div>
            <p className="text-xs text-stone-300 mt-1">
              Sposta da <strong className="font-mono-num text-amber-300">{pendingConquest.minArmies}</strong> a{' '}
              <strong className="font-mono-num text-amber-300">{pendingConquest.maxArmies}</strong> armate da{' '}
              {pendingConquest.fromName} verso {pendingConquest.toName}.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-stone-300">
              <span>Armate da avanzare</span>
              <span className="font-mono-num text-base font-bold text-amber-300">{moveCount}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMoveCount(pendingConquest.minArmies)}
                className="px-2 py-1 rounded bg-stone-900 border border-stone-700 text-[11px] font-mono-num text-stone-300 hover:text-white cursor-pointer"
              >
                Min
              </button>
              <button
                type="button"
                onClick={() => setMoveCount((c) => Math.max(pendingConquest.minArmies, c - 1))}
                className="w-8 h-8 rounded bg-stone-900 border border-stone-700 text-xs font-mono-num font-bold text-stone-200 hover:text-white cursor-pointer"
              >
                -1
              </button>
              <input
                type="range"
                min={pendingConquest.minArmies}
                max={pendingConquest.maxArmies}
                value={moveCount}
                onChange={(e) => setMoveCount(Number(e.target.value))}
                className="flex-1 accent-amber-500 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => setMoveCount((c) => Math.min(pendingConquest.maxArmies, c + 1))}
                className="w-8 h-8 rounded bg-stone-900 border border-stone-700 text-xs font-mono-num font-bold text-stone-200 hover:text-white cursor-pointer"
              >
                +1
              </button>
              <button
                type="button"
                onClick={() => setMoveCount(pendingConquest.maxArmies)}
                className="px-2 py-1 rounded bg-stone-900 border border-stone-700 text-[11px] font-mono-num text-stone-300 hover:text-white cursor-pointer"
              >
                Max
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-stone-400">
              <span>Min ({pendingConquest.minArmies})</span>
              <span>Restano a {pendingConquest.fromName}: {pendingConquest.maxArmies + 1 - moveCount}</span>
              <span>Max ({pendingConquest.maxArmies})</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onConfirmConquestMove(moveCount)}
            className="w-full flex items-center justify-center gap-2 min-h-[44px] py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white font-bold text-xs transition-all cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>Conferma Avanzata ({moveCount} armate)</span>
          </button>
        </div>
      ) : null}

      {/* Preparazione Attacco Selezionato */}
      {!pendingConquest && sourceName && targetName && canAttackNow ? (
        <div className="rounded-lg bg-[#1d1511] border border-red-900/60 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-semibold text-amber-300 truncate">{sourceName} ({sourceArmies})</span>
              <ArrowRight className="w-3.5 h-3.5 text-red-400 shrink-0" />
              <span className="font-semibold text-red-300 truncate">{targetName} ({targetArmies})</span>
            </div>
            {onCancelSelection && (
              <button
                type="button"
                onClick={onCancelSelection}
                className="text-[11px] text-stone-400 hover:text-stone-200 underline shrink-0 cursor-pointer"
              >
                Annulla
              </button>
            )}
          </div>

          {(() => {
            const usableAttack = Math.max(0, sourceArmies - 1);
            const delta = usableAttack - targetArmies;
            const tone =
              delta >= 3
                ? 'bg-emerald-950/60 border-emerald-700/50 text-emerald-300'
                : delta >= 1
                ? 'bg-amber-950/50 border-amber-700/40 text-amber-300'
                : delta === 0
                ? 'bg-stone-900/80 border-stone-700/60 text-stone-300'
                : 'bg-red-950/60 border-red-800/50 text-red-300';
            const label =
              delta >= 3
                ? `Vantaggio netto (+${delta} armate d'assalto)`
                : delta >= 1
                ? `Leggero vantaggio (+${delta})`
                : delta === 0
                ? 'Scontro equilibrato (parità)'
                : `Svantaggio tattico (${delta})`;
            return (
              <div className={`px-2.5 py-1 rounded border text-[11px] font-medium flex items-center justify-between ${tone}`}>
                <span>Forza d&apos;assalto: {usableAttack} vs {targetArmies}</span>
                <span className="font-semibold">{label}</span>
              </div>
            );
          })()}

          <div className="flex items-center justify-between gap-2 text-xs text-stone-300">
            <span className="flex items-center gap-1.5">
              <Swords className="w-3.5 h-3.5 text-red-400" />
              Dadi Attacco (Rossi):
            </span>
            <div className="flex items-center gap-1 bg-stone-900 p-0.5 rounded-md border border-stone-800">
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  type="button"
                  disabled={n > maxAttackDice || isRolling}
                  onClick={() => onChangeAttackDice(n)}
                  className={`min-w-[34px] min-h-[34px] px-2.5 py-1 rounded text-xs font-mono-num font-bold transition-colors cursor-pointer disabled:opacity-30 ${
                    chosenAttackDice === n
                      ? 'bg-red-600 text-white'
                      : 'text-stone-400 hover:text-stone-100'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-stone-400">
            <span className="flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-blue-400" />
              Dadi Difesa (Blu · auto max 3):
            </span>
            <span className="font-mono-num font-bold text-blue-300">
              {defenseDiceCount} {defenseDiceCount === 1 ? 'dado' : 'dadi'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isRolling || maxAttackDice < 1}
              onClick={onRollAttack}
              className="flex-1 flex items-center justify-center gap-2 min-h-[46px] py-2.5 px-3 rounded-lg bg-red-700 hover:bg-red-600 active:scale-[0.98] disabled:opacity-50 text-white font-bold text-xs sm:text-sm transition-all cursor-pointer"
            >
              <Dices className="w-4 h-4 shrink-0" />
              <span>
                {isRolling
                  ? 'Lancio dadi...'
                  : `Lancia ${chosenAttackDice} vs ${defenseDiceCount}`}
              </span>
            </button>

            {onBlitzAttack && sourceArmies >= 4 && targetArmies >= 2 && (
              <button
                type="button"
                disabled={isRolling}
                onClick={onBlitzAttack}
                title="Assalto rapido continuo fino alla conquista o ad esaurimento armate"
                className="flex items-center justify-center gap-1.5 min-h-[46px] px-3 py-2.5 rounded-lg bg-amber-600 hover:bg-amber-500 active:scale-[0.98] disabled:opacity-50 text-stone-950 font-bold text-xs transition-all shrink-0 cursor-pointer"
              >
                <Zap className="w-4 h-4 shrink-0" />
                <span>Blitz</span>
              </button>
            )}
          </div>
        </div>
      ) : null}

      {/* Vassoio Fisico Feltro Verde con Risultato Dadi */}
      <div className="rounded-xl bg-baize-felt baize-stitched border border-stone-700/80 p-3.5 space-y-3">
        {isRolling ? (
          <div className="space-y-3 py-1">
            <div className="text-center text-xs font-medium text-amber-300">
              I dadi stanno rotolando sul panno...
            </div>
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-red-300">Attacco</div>
                <div className="flex items-center justify-center gap-1.5">
                  {rollingFaces.atk.map((val, i) => (
                    <RisikoDie3D key={`ra-${i}`} value={val} side="ATTACK" rolling animKey={`ra-${i}`} />
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-blue-300">Difesa</div>
                <div className="flex items-center justify-center gap-1.5">
                  {rollingFaces.def.map((val, i) => (
                    <RisikoDie3D key={`rd-${i}`} value={val} side="DEFENSE" rolling animKey={`rd-${i}`} />
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : lastCombat ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-[11px] text-stone-300">
              <span className="truncate">
                <strong className="text-red-300">{lastCombat.fromTerritoryName}</strong> →{' '}
                <strong className="text-blue-300">{lastCombat.toTerritoryName}</strong>
              </span>
              {lastCombat.conquered && (
                <span className="text-emerald-300 font-bold shrink-0 ml-2">CONQUISTATO</span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="space-y-1.5">
                <div className="text-[11px] text-red-300 font-medium truncate">
                  {lastCombat.attackerName} (-{lastCombat.attackerLosses})
                </div>
                <div className="flex items-center justify-center gap-1.5 flex-wrap">
                  {lastCombat.attackDice.map((val, i) => {
                    const pair = lastCombat.pairs[i];
                    const outcome = pair ? (pair.winner === 'ATTACK' ? 'WIN' : 'LOSE') : 'NONE';
                    return (
                      <RisikoDie3D
                        key={`a-${combatSeq}-${i}`}
                        value={val}
                        side="ATTACK"
                        outcome={outcome}
                        animKey={`a-${combatSeq}-${i}`}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] text-blue-300 font-medium truncate">
                  {lastCombat.defenderName} (-{lastCombat.defenderLosses})
                </div>
                <div className="flex items-center justify-center gap-1.5 flex-wrap">
                  {lastCombat.defenseDice.map((val, i) => {
                    const pair = lastCombat.pairs[i];
                    const outcome = pair ? (pair.winner === 'DEFENSE' ? 'WIN' : 'LOSE') : 'NONE';
                    return (
                      <RisikoDie3D
                        key={`d-${combatSeq}-${i}`}
                        value={val}
                        side="DEFENSE"
                        outcome={outcome}
                        animKey={`d-${combatSeq}-${i}`}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Confronto Coppia per Coppia */}
            <div className="pt-2 border-t border-stone-700/60 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] font-mono-num">
              {lastCombat.pairs.map((p, idx) => (
                <span
                  key={idx}
                  className={p.winner === 'ATTACK' ? 'text-red-200' : 'text-blue-200'}
                >
                  {p.attack} vs {p.defense} →{' '}
                  <strong>{p.winner === 'ATTACK' ? 'Dif -1' : 'Att -1'}</strong>
                </span>
              ))}
            </div>
          </div>
        ) : (
          <div className="py-4 text-center space-y-1">
            <p className="text-xs text-stone-300">
              Nessun lancio ancora in questo turno.
            </p>
            <p className="text-[11px] text-stone-400">
              In fase Attacco seleziona un tuo territorio (min. 2 armate) e un nemico confinante.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
