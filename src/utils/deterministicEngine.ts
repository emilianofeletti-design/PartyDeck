// Motori Deterministici Locali (100% Browser, Zero AI, Costo Zero)

export class DeterministicRNG {
  private state: number;

  constructor(seedInput: string | number) {
    if (typeof seedInput === 'number') {
      this.state = seedInput >>> 0 || 0x6d2b79f5;
    } else {
      let h = 2166136261 >>> 0;
      for (let i = 0; i < seedInput.length; i++) {
        h ^= seedInput.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      this.state = h >>> 0 || 0x6d2b79f5;
    }
  }

  // Mulberry32 deterministic PRNG returning float in [0, 1)
  public nextFloat(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // Deterministic integer in [min, max] inclusive
  public nextInt(min: number, max: number): number {
    return min + Math.floor(this.nextFloat() * (max - min + 1));
  }

  // Deterministic Fisher-Yates shuffle
  public shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = this.nextInt(0, i);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }
}

// ============================================================================
// 1. MOTORE TATTICO DETERMINISTICO PER RISICO
// ============================================================================

export interface RisicoNodeDef {
  id: string;
  name: string;
  continent: string;
  neighbors: string[];
}

export interface RisicoNodeState {
  ownerId: string;
  armies: number;
}

/**
 * Calcola in modo 100% deterministico il territorio migliore su cui schierare i rinforzi.
 * Formula: Score(T) = (PressioneNemicaConfinante * 3) + (BonusContinenteQuasiCompleto * 12) - ArmateAttuali
 */
export function computeDeterministicRisicoReinforcement(
  playerId: string,
  territories: Record<string, RisicoNodeState>,
  definitions: RisicoNodeDef[]
): { territoryId: string; formulaScore: number } | null {
  const ownedDefs = definitions.filter((d) => territories[d.id]?.ownerId === playerId);
  if (ownedDefs.length === 0) return null;

  let bestId = ownedDefs[0].id;
  let bestScore = -999999;

  for (const def of ownedDefs) {
    const ownArmies = territories[def.id]?.armies ?? 1;
    let enemyNeighborArmies = 0;
    let enemyNeighborCount = 0;
    let weakestEnemyNeighbor = 999;

    for (const nId of def.neighbors) {
      const nState = territories[nId];
      if (nState && nState.ownerId !== playerId) {
        enemyNeighborArmies += nState.armies;
        enemyNeighborCount += 1;
        if (nState.armies < weakestEnemyNeighbor) {
          weakestEnemyNeighbor = nState.armies;
        }
      }
    }

    // Se è un territorio interno senza nemici confinanti, penalizza lo schieramento
    if (enemyNeighborCount === 0) {
      const interiorScore = -1000 - ownArmies * 4;
      if (interiorScore > bestScore) {
        bestScore = interiorScore;
        bestId = def.id;
      }
      continue;
    }

    // Calcola percentuale di possesso del continente
    const continentTerrs = definitions.filter((d) => d.continent === def.continent);
    const ownedInContinent = continentTerrs.filter(
      (d) => territories[d.id]?.ownerId === playerId
    ).length;
    const continentRatioBonus = Math.round((ownedInContinent / continentTerrs.length) * 18);

    // Evita accumuli eccessivi su un singolo territorio quando è già molto più forte dei vicini
    const overkillPenalty =
      ownArmies > enemyNeighborArmies + 4 ? (ownArmies - enemyNeighborArmies) * 5 : 0;
    const breakthroughBonus = ownArmies <= weakestEnemyNeighbor + 2 ? 10 : 0;

    const score =
      enemyNeighborArmies * 3 +
      enemyNeighborCount * 5 +
      continentRatioBonus +
      breakthroughBonus -
      ownArmies * 2 -
      overkillPenalty;

    if (score > bestScore) {
      bestScore = score;
      bestId = def.id;
    }
  }

  return { territoryId: bestId, formulaScore: bestScore };
}

/**
 * Seleziona l'attacco con il miglior differenziale matematico:
 * Consente attacchi da qualsiasi territorio con >= 2 armate quando ha vantaggio (delta >= 1)
 * oppure parità con almeno 4 armate (3 dadi d'attacco).
 */
export function computeDeterministicRisicoAttack(
  playerId: string,
  territories: Record<string, RisicoNodeState>,
  definitions: RisicoNodeDef[]
): { sourceId: string; targetId: string; advantageDelta: number } | null {
  let bestSource: string | null = null;
  let bestTarget: string | null = null;
  let bestScore = -999999;

  for (const srcDef of definitions) {
    const srcState = territories[srcDef.id];
    if (!srcState || srcState.ownerId !== playerId || srcState.armies < 2) continue;

    for (const nId of srcDef.neighbors) {
      const trgState = territories[nId];
      if (!trgState || trgState.ownerId === playerId) continue;

      const delta = srcState.armies - trgState.armies;
      // Attacca se ha almeno +1 armata di vantaggio, oppure se è in parità ma lancia con 3 dadi (>= 4 armate)
      const canEngage = delta >= 1 || (delta === 0 && srcState.armies >= 4);
      if (!canEngage) continue;

      const trgDef = definitions.find((d) => d.id === nId);
      const sameContinentBonus = trgDef?.continent === srcDef.continent ? 8 : 0;
      const oneDefenderBonus = trgState.armies === 1 ? 7 : 0;
      const score = delta * 10 + sameContinentBonus + oneDefenderBonus - trgState.armies;

      if (score > bestScore) {
        bestScore = score;
        bestSource = srcDef.id;
        bestTarget = nId;
      }
    }
  }

  if (!bestSource || !bestTarget) return null;
  return {
    sourceId: bestSource,
    targetId: bestTarget,
    advantageDelta:
      (territories[bestSource]?.armies ?? 0) - (territories[bestTarget]?.armies ?? 0),
  };
}

/**
 * Spostamento strategico deterministico di fine turno:
 * sposta 1 armata da un territorio interno sicuro (0 vicini nemici, armate >= 2)
 * verso un territorio alleato confinante esposto al fronte.
 */
export function computeDeterministicRisicoManeuver(
  playerId: string,
  territories: Record<string, RisicoNodeState>,
  definitions: RisicoNodeDef[]
): { fromId: string; toId: string } | null {
  for (const def of definitions) {
    const st = territories[def.id];
    if (!st || st.ownerId !== playerId || st.armies < 2) continue;

    const hasEnemyNeighbor = def.neighbors.some(
      (nId) => territories[nId]?.ownerId !== playerId
    );
    if (hasEnemyNeighbor) continue;

    // Cerca un vicino alleato che confina con almeno un nemico
    const frontlineAllyId = def.neighbors.find((nId) => {
      if (territories[nId]?.ownerId !== playerId) return false;
      const allyDef = definitions.find((d) => d.id === nId);
      return allyDef?.neighbors.some((nn) => territories[nn]?.ownerId !== playerId);
    });

    if (frontlineAllyId) {
      return { fromId: def.id, toId: frontlineAllyId };
    }
  }
  return null;
}

// ============================================================================
// 2. MOTORE DETERMINISTICO CAPOSPIA PER CODICE SEGRETO (0 AI)
// ============================================================================

const DETERMINISTIC_CLUE_LEXICON: Record<string, string[]> = {
  LAGUNA: ['VENEZIA', 'GONDOLA', 'PONTILE', 'PONTE', 'ISOLA', 'BARCHE', 'VELA'],
  MARE: ['OCEANO', 'BALENA', 'VELA', 'FARO', 'ISOLA', 'SABBIA', 'BARCHE', 'PONTILE'],
  NOTTE: ['OMBRA', 'LUNA', 'STELLA', 'NOTTE', 'SOGNO', 'LANTERNA', 'MISTERO'],
  REALE: ['CORONA', 'RE', 'REGINA', 'CASTELLO', 'TORRE', 'TRENO', 'TESORO', 'ANELLO'],
  PREZIOSO: ['ORO', 'ARGENTO', 'DIAMANTE', 'PERLA', 'TESORO', 'ANELLO', 'CRISTALLO', 'MONETA'],
  COMBATTERE: ['SPADA', 'SCUDO', 'ARCO', 'FRECCIA', 'CAVALLO', 'TORRE', 'DRAGO'],
  NATURA: ['BOSCO', 'ALBERO', 'SEME', 'FRUTTO', 'ROSA', 'GIARDINO', 'FIUME', 'SORGENTE'],
  METEO: ['VENTO', 'PIOGGIA', 'TUONO', 'NUVOLA', 'NEVE', 'FUOCO', 'VOLCANO'],
  ANIMALE: ['FARFALLA', 'AQUILA', 'RAGNO', 'TIGRE', 'BALENA', 'CAVALLO', 'DRAGO'],
  MUSICA: ['PIANO', 'MUSICA', 'VIOLINO', 'TEATRO', 'CAMPANA'],
  SEGRETO: ['CODICE', 'CHIAVE', 'SEGRETO', 'SPIA', 'MASCHERA', 'MISTERO', 'SIGILLO', 'LETTERA'],
  TEMPO: ['OROLOGIO', 'TEMPO', 'CLESSIDRA', 'LUNA', 'STORIA'],
  METALLO: ['FERRO', 'RAME', 'ORO', 'ARGENTO', 'SPADA', 'SCUDO', 'CHIAVE', 'MONETA'],
  CASA: ['TAVOLO', 'PORTA', 'SPECCHIO', 'SCALA', 'TAPPETO', 'CHIAVE', 'GIARDINO', 'CAFFÈ'],
  VIAGGIO: ['BUSSOLA', 'MAPPA', 'VIAGGIO', 'TRENO', 'ZAINO', 'TENDA', 'FARO'],
  SCRITTURA: ['CARTA', 'LIBRO', 'PIUMA', 'INCHIOSTRO', 'SIGILLO', 'LETTERA', 'CODICE'],
  SCACCHI: ['SCACCHI', 'RE', 'REGINA', 'ALFIERE', 'TORRE', 'CAVALLO'],
};

export interface BoardWordSlot {
  word: string;
  role: 'RED' | 'BLUE' | 'NEUTRAL' | 'ASSASSIN';
  revealed: boolean;
}

/**
 * Algoritmo deterministico locale di intersezione insiemistica per generare
 * un indizio valido del Capospia senza usare alcuna AI.
 */
export function computeDeterministicSpymasterClue(
  board: BoardWordSlot[],
  team: 'RED' | 'BLUE'
): { clueWord: string; count: number; matchedWords: string[] } {
  const unrevealed = board.filter((c) => !c.revealed);
  const myTeamWords = new Set(
    unrevealed.filter((c) => c.role === team).map((c) => c.word)
  );
  const forbiddenWords = new Set(
    unrevealed.filter((c) => c.role !== team).map((c) => c.word)
  );
  const boardWordSet = new Set(board.map((c) => c.word));

  let bestClue = 'OBIETTIVO';
  let bestMatches: string[] = [];

  for (const [clueCandidate, associatedWords] of Object.entries(DETERMINISTIC_CLUE_LEXICON)) {
    if (boardWordSet.has(clueCandidate)) continue;

    // Scarta l'indizio se tocca l'Assassino o parole avversarie/neutrali non ancora rivelate
    const touchesForbidden = associatedWords.some((w) => forbiddenWords.has(w));
    if (touchesForbidden) continue;

    const matches = associatedWords.filter((w) => myTeamWords.has(w));
    if (matches.length > bestMatches.length) {
      bestMatches = matches;
      bestClue = clueCandidate;
    }
  }

  if (bestMatches.length === 0) {
    const firstAvailable = Array.from(myTeamWords)[0] || 'AGENTE';
    return {
      clueWord: `INIZIALE-${firstAvailable.charAt(0)}`,
      count: 1,
      matchedWords: [firstAvailable],
    };
  }

  return {
    clueWord: bestClue,
    count: bestMatches.length,
    matchedWords: bestMatches,
  };
}

// ============================================================================
// 3. MOTORE DETERMINISTICO PER CAROVANA TRIVIA
// ============================================================================

/**
 * Calcola la risposta dell'Automa CPU usando una funzione di hash aritmetica
 * deterministica basata su ID domanda e indice del giocatore (nessun Math.random, nessuna AI).
 */
export function computeDeterministicTriviaChoice(
  questionId: number,
  correctIndex: number,
  playerId: string,
  turnIdx: number
): number {
  let idHash = 0;
  for (let i = 0; i < playerId.length; i++) {
    idHash = (idHash * 31 + playerId.charCodeAt(i)) >>> 0;
  }
  const deterministicScore = ((questionId * 37 + turnIdx * 13 + idHash) >>> 0) % 100;
  // L'Automa risponde correttamente nel 75% dei casi in modo 100% deterministico
  if (deterministicScore < 75) {
    return correctIndex;
  }
  return (correctIndex + 1 + (deterministicScore % 3)) % 4;
}
