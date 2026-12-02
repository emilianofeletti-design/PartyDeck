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
// 1. MOTORE TATTICO DETERMINISTICO PER WARWORLD (OBJECTIVE-AWARE, ZERO AI)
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

export interface RisicoBotObjectiveGoal {
  kind: 'TERRITORIES' | 'CONTINENTS' | 'DESTROY_COLOR';
  requiredContinents?: string[];
  plusAnyThirdContinent?: boolean;
  targetPlayerId?: string | null;
  minTerritories?: number;
  minArmiesPerTerritory?: number;
}

/**
 * Individua eventuali continenti target dell'obiettivo (incluso il 3° continente
 * più vicino al completamento se l'obiettivo prevede "+ 1 altro continente").
 */
function getGoalTargetContinents(
  playerId: string,
  territories: Record<string, RisicoNodeState>,
  definitions: RisicoNodeDef[],
  goal?: RisicoBotObjectiveGoal
): Set<string> {
  const result = new Set<string>();
  if (!goal || goal.kind !== 'CONTINENTS' || !goal.requiredContinents) {
    return result;
  }
  goal.requiredContinents.forEach((c) => result.add(c));

  if (goal.plusAnyThirdContinent) {
    const allConts = Array.from(new Set(definitions.map((d) => d.continent)));
    const extraConts = allConts.filter((c) => !result.has(c));
    // Verifica se un terzo continente è già controllato
    const alreadyOwnedThird = extraConts.some((c) => {
      const inC = definitions.filter((d) => d.continent === c);
      return inC.length > 0 && inC.every((d) => territories[d.id]?.ownerId === playerId);
    });
    if (!alreadyOwnedThird && extraConts.length > 0) {
      // Scegli il terzo continente più facile/più vicino al completamento
      let bestCont = extraConts[0];
      let bestScore = -999;
      for (const c of extraConts) {
        const inC = definitions.filter((d) => d.continent === c);
        const owned = inC.filter((d) => territories[d.id]?.ownerId === playerId).length;
        const missing = inC.length - owned;
        const score = (owned / inC.length) * 100 - missing * 12;
        if (score > bestScore) {
          bestScore = score;
          bestCont = c;
        }
      }
      result.add(bestCont);
    }
  }

  return result;
}

/**
 * Calcola in modo 100% deterministico il territorio migliore su cui schierare i rinforzi,
 * tenendo conto della pressione nemica, dei continenti e dell'obiettivo segreto del Bot.
 */
export function computeDeterministicRisicoReinforcement(
  playerId: string,
  territories: Record<string, RisicoNodeState>,
  definitions: RisicoNodeDef[],
  goal?: RisicoBotObjectiveGoal
): { territoryId: string; formulaScore: number } | null {
  const ownedDefs = definitions.filter((d) => territories[d.id]?.ownerId === playerId);
  if (ownedDefs.length === 0) return null;

  const defById = new Map<string, RisicoNodeDef>(definitions.map((d) => [d.id, d]));
  const goalContinents = getGoalTargetContinents(playerId, territories, definitions, goal);
  const needsGarrison2 =
    goal?.kind === 'TERRITORIES' && (goal.minArmiesPerTerritory ?? 1) >= 2;
  const minTerrTarget = goal?.minTerritories ?? 18;
  const qualifiedGarrison2 = needsGarrison2
    ? ownedDefs.filter((d) => (territories[d.id]?.armies ?? 0) >= 2).length
    : 0;
  // Se il Bot ha obiettivo "18 Territori con 2+ armate" e possiede già >= 16 territori,
  // dà massima priorità a portare a 2 armate i territori presidiati da 1 sola armata!
  const prioritizeGarrisonFinish =
    needsGarrison2 && ownedDefs.length >= minTerrTarget - 2 && qualifiedGarrison2 < minTerrTarget;

  let bestId = ownedDefs[0].id;
  let bestScore = -999999;

  for (const def of ownedDefs) {
    const ownArmies = territories[def.id]?.armies ?? 1;
    let enemyNeighborArmies = 0;
    let enemyNeighborCount = 0;
    let weakestEnemyNeighbor = 999;
    let bordersGoalContinentEnemy = false;
    let bordersTargetPlayer = false;

    for (const nId of def.neighbors) {
      const nState = territories[nId];
      if (nState && nState.ownerId !== playerId) {
        enemyNeighborArmies += nState.armies;
        enemyNeighborCount += 1;
        if (nState.armies < weakestEnemyNeighbor) {
          weakestEnemyNeighbor = nState.armies;
        }
        const nDef = defById.get(nId);
        if (nDef && goalContinents.has(nDef.continent)) {
          bordersGoalContinentEnemy = true;
        }
        if (goal?.kind === 'DESTROY_COLOR' && goal.targetPlayerId && nState.ownerId === goal.targetPlayerId) {
          bordersTargetPlayer = true;
        }
      }
    }

    // Obiettivo 18 Territori Presidiati: porta subito a 2 armate i territori con 1 sola armata
    if (prioritizeGarrisonFinish && ownArmies === 1) {
      const garrisonScore = 500 + enemyNeighborCount * 10;
      if (garrisonScore > bestScore) {
        bestScore = garrisonScore;
        bestId = def.id;
      }
      continue;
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
    const continentIncomplete = ownedInContinent < continentTerrs.length;
    const continentRatioBonus = Math.round((ownedInContinent / continentTerrs.length) * 18);

    // Bonus tattico legato all'obiettivo segreto
    let objectiveBonus = 0;
    if (bordersGoalContinentEnemy) objectiveBonus += 28;
    if (goalContinents.has(def.continent) && continentIncomplete) objectiveBonus += 14;
    if (bordersTargetPlayer) objectiveBonus += 34;

    // Evita accumuli eccessivi su un singolo territorio quando è già molto più forte dei vicini
    const overkillPenalty =
      ownArmies > enemyNeighborArmies + 5 ? (ownArmies - enemyNeighborArmies) * 4 : 0;
    const breakthroughBonus = ownArmies <= weakestEnemyNeighbor + 2 ? 12 : 0;

    const score =
      enemyNeighborArmies * 3 +
      enemyNeighborCount * 4 +
      continentRatioBonus +
      objectiveBonus +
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
 * Seleziona l'attacco con il miglior differenziale matematico e massima aderenza
 * all'obiettivo segreto del Bot (continenti bersaglio, colore da eliminare o 18/24 territori).
 */
export function computeDeterministicRisicoAttack(
  playerId: string,
  territories: Record<string, RisicoNodeState>,
  definitions: RisicoNodeDef[],
  goal?: RisicoBotObjectiveGoal
): { sourceId: string; targetId: string; advantageDelta: number } | null {
  const defById = new Map<string, RisicoNodeDef>(definitions.map((d) => [d.id, d]));
  const goalContinents = getGoalTargetContinents(playerId, territories, definitions, goal);
  const needsGarrison2 =
    goal?.kind === 'TERRITORIES' && (goal.minArmiesPerTerritory ?? 1) >= 2;
  const ownedCount = definitions.filter((d) => territories[d.id]?.ownerId === playerId).length;

  // Se il Bot ha obiettivo 18 Territori Presidiati e ha già >= 18 territori,
  // evita attacchi rischiosi che scendono sotto 2 armate sul territorio sorgente
  const preserveGarrison = needsGarrison2 && ownedCount >= (goal?.minTerritories ?? 18);

  let bestSource: string | null = null;
  let bestTarget: string | null = null;
  let bestScore = -999999;

  for (const srcDef of definitions) {
    const srcState = territories[srcDef.id];
    if (!srcState || srcState.ownerId !== playerId || srcState.armies < 2) continue;
    if (preserveGarrison && srcState.armies < 4) continue;

    for (const nId of srcDef.neighbors) {
      const trgState = territories[nId];
      if (!trgState || trgState.ownerId === playerId) continue;

      const delta = srcState.armies - trgState.armies;
      const trgDef = defById.get(nId);
      const isGoalCont = Boolean(trgDef && goalContinents.has(trgDef.continent));
      const isGoalPlayer = Boolean(
        goal?.kind === 'DESTROY_COLOR' && goal.targetPlayerId && trgState.ownerId === goal.targetPlayerId
      );

      // Condizione di ingaggio:
      // - Standard: vantaggio >= +1 armata, oppure parità con 3 dadi (>= 4 armate)
      // - Bersaglio diretto dell'obiettivo: accetta anche parità con >= 3 armate
      const canEngage =
        delta >= 1 ||
        (delta === 0 && srcState.armies >= 4) ||
        ((isGoalCont || isGoalPlayer) && delta === 0 && srcState.armies >= 3);
      if (!canEngage) continue;

      const sameContinentBonus = trgDef?.continent === srcDef.continent ? 8 : 0;
      const oneDefenderBonus = trgState.armies === 1 ? 8 : 0;

      // Bonus completamento continente (anche non obiettivo, per generare rinforzi extra)
      let nearContinentBonus = 0;
      if (trgDef) {
        const contTerrs = definitions.filter((d) => d.continent === trgDef.continent);
        const ownedInC = contTerrs.filter((d) => territories[d.id]?.ownerId === playerId).length;
        if (ownedInC === contTerrs.length - 1) nearContinentBonus = 22;
        else if (ownedInC >= Math.ceil(contTerrs.length * 0.6)) nearContinentBonus = 10;
      }

      const objectiveBonus = (isGoalCont ? 30 : 0) + (isGoalPlayer ? 36 : 0);

      const score =
        delta * 10 +
        sameContinentBonus +
        oneDefenderBonus +
        nearContinentBonus +
        objectiveBonus -
        trgState.armies;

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
 * Calcola in modo intelligente quante armate avanzare nel territorio appena conquistato:
 * - Se l'obiettivo richiede 2+ armate per territorio (18 Presidiati), lascia almeno 2 armate dietro quando possibile.
 * - Se il territorio conquistato è un vicolo cieco interno (0 vicini nemici) mentre la sorgente è al fronte,
 *   avanza solo il minimo necessario per non intrappolare l'esercito.
 * - Altrimenti avanza il massimo (o divide equilibratamente se entrambi i territori sono al fronte).
 */
export function computeDeterministicConquestAdvance(
  playerId: string,
  fromId: string,
  toId: string,
  remAtk: number,
  minMove: number,
  maxMove: number,
  territories: Record<string, RisicoNodeState>,
  definitions: RisicoNodeDef[],
  goal?: RisicoBotObjectiveGoal
): number {
  if (minMove >= maxMove) return minMove;

  const defById = new Map<string, RisicoNodeDef>(definitions.map((d) => [d.id, d]));
  const fromDef = defById.get(fromId);
  const toDef = defById.get(toId);

  const fromEnemyCount =
    fromDef?.neighbors.filter((nId) => nId !== toId && territories[nId]?.ownerId !== playerId).length ?? 0;
  const toEnemyCount =
    toDef?.neighbors.filter((nId) => nId !== fromId && territories[nId]?.ownerId !== playerId).length ?? 0;

  const needsGarrison2 =
    goal?.kind === 'TERRITORIES' && (goal.minArmiesPerTerritory ?? 1) >= 2;

  // Caso 1: target è un territorio interno senza sbocchi nemici mentre source è ancora al fronte
  if (toEnemyCount === 0 && fromEnemyCount > 0) {
    if (needsGarrison2 && minMove < 2 && maxMove >= 2 && remAtk >= 4) {
      return 2;
    }
    return minMove;
  }

  // Caso 2: obiettivo 18 Territori Presidiati -> cerca di lasciare 2 armate in source e almeno 2 in target
  if (needsGarrison2 && remAtk >= 4) {
    const leaveTwoMax = Math.max(minMove, remAtk - 2);
    return Math.min(maxMove, leaveTwoMax);
  }

  // Caso 3: entrambi esposti al fronte e stack grande -> tieni una guarnigione minima di sicurezza dietro
  if (fromEnemyCount > 0 && toEnemyCount > 0 && remAtk >= 7) {
    const keepBehind = Math.min(3, Math.floor(remAtk * 0.25));
    return Math.max(minMove, Math.min(maxMove, remAtk - keepBehind));
  }

  return maxMove;
}

/**
 * Spostamento strategico deterministico di fine turno (con BFS multi-hop verso il fronte!):
 * - Se l'obiettivo richiede 2+ armate per territorio (18 Presidiati), può trasferire 1 armata
 *   da un alleato con 3+ armate verso un alleato confinante fermo a 1 armata.
 * - Altrimenti usa una BFS dai territori di fronte per spostare armate intrappolate
 *   nelle retrovie (anche a 2-3 salti dal fronte!) di 1 passo verso la prima linea.
 */
export function computeDeterministicRisicoManeuver(
  playerId: string,
  territories: Record<string, RisicoNodeState>,
  definitions: RisicoNodeDef[],
  goal?: RisicoBotObjectiveGoal
): { fromId: string; toId: string; amount: number } | null {
  const defById = new Map<string, RisicoNodeDef>(definitions.map((d) => [d.id, d]));
  const ownedDefs = definitions.filter((d) => territories[d.id]?.ownerId === playerId);
  if (ownedDefs.length < 2) return null;

  const needsGarrison2 =
    goal?.kind === 'TERRITORIES' && (goal.minArmiesPerTerritory ?? 1) >= 2;
  const keepMin = needsGarrison2 ? 2 : 1;

  // Caso speciale 18 Territori Presidiati: porta un territorio confinante da 1 a 2 armate
  if (needsGarrison2) {
    for (const def of ownedDefs) {
      const st = territories[def.id];
      if (!st || st.armies < 3) continue;
      const weakAllyId = def.neighbors.find(
        (nId) => territories[nId]?.ownerId === playerId && (territories[nId]?.armies ?? 0) === 1
      );
      if (weakAllyId) {
        return { fromId: def.id, toId: weakAllyId, amount: 1 };
      }
    }
  }

  // BFS multi-hop: calcola la distanza di ogni territorio posseduto dalla prima linea nemica
  const distToFront = new Map<string, number>();
  const queue: string[] = [];

  for (const def of ownedDefs) {
    const hasEnemy = def.neighbors.some((nId) => territories[nId]?.ownerId !== playerId);
    if (hasEnemy) {
      distToFront.set(def.id, 0);
      queue.push(def.id);
    }
  }

  while (queue.length > 0) {
    const curId = queue.shift()!;
    const curDist = distToFront.get(curId) ?? 0;
    const curDef = defById.get(curId);
    if (!curDef) continue;
    for (const nId of curDef.neighbors) {
      if (territories[nId]?.ownerId === playerId && !distToFront.has(nId)) {
        distToFront.set(nId, curDist + 1);
        queue.push(nId);
      }
    }
  }

  // Trova il territorio interno (dist >= 1) con il maggior surplus di armate e spostalo verso il fronte
  let bestMove: { fromId: string; toId: string; amount: number; score: number } | null = null;

  for (const def of ownedDefs) {
    const dist = distToFront.get(def.id);
    if (dist === undefined || dist === 0) continue; // già al fronte o isola completamente isolata

    const st = territories[def.id];
    const surplus = (st?.armies ?? 1) - keepMin;
    if (surplus < 1) continue;

    // Scegli il vicino alleato più vicino al fronte (dist < curDist) con maggiore pressione nemica
    let bestNeighbor: string | null = null;
    let bestNeighborScore = -99999;

    for (const nId of def.neighbors) {
      if (territories[nId]?.ownerId !== playerId) continue;
      const nDist = distToFront.get(nId);
      if (nDist === undefined || nDist >= dist) continue;

      const nDef = defById.get(nId);
      const enemyPressure =
        nDef?.neighbors.reduce((sum, nn) => {
          const nnSt = territories[nn];
          return nnSt && nnSt.ownerId !== playerId ? sum + nnSt.armies : sum;
        }, 0) ?? 0;

      const nScore = (10 - nDist) * 20 + enemyPressure;
      if (nScore > bestNeighborScore) {
        bestNeighborScore = nScore;
        bestNeighbor = nId;
      }
    }

    if (bestNeighbor) {
      const moveScore = surplus * 15 - dist * 3;
      if (!bestMove || moveScore > bestMove.score) {
        bestMove = { fromId: def.id, toId: bestNeighbor, amount: surplus, score: moveScore };
      }
    }
  }

  return bestMove ? { fromId: bestMove.fromId, toId: bestMove.toId, amount: bestMove.amount } : null;
}

// ============================================================================
// 2. MOTORE DETERMINISTICO CAPOSPIA PER CODICE SEGRETO (0 AI)
// ============================================================================

const DETERMINISTIC_CLUE_LEXICON: Record<string, string[]> = {
  LAGUNA: ['VENEZIA', 'GONDOLA', 'PONTILE', 'PONTE', 'ISOLA', 'BARCHE', 'VELA', 'PIAZZA'],
  MARE: ['OCEANO', 'BALENA', 'VELA', 'FARO', 'ISOLA', 'SABBIA', 'BARCHE', 'PONTILE', 'PERLA'],
  NOTTE: ['OMBRA', 'LUNA', 'STELLA', 'NOTTE', 'SOGNO', 'LANTERNA', 'MISTERO', 'CIMITERO'],
  REALE: ['CORONA', 'RE', 'REGINA', 'CASTELLO', 'TORRE', 'TESORO', 'ANELLO', 'CAVALLO'],
  PREZIOSO: ['ORO', 'ARGENTO', 'DIAMANTE', 'PERLA', 'TESORO', 'ANELLO', 'CRISTALLO', 'MONETA'],
  COMBATTERE: ['SPADA', 'SCUDO', 'ARCO', 'FRECCIA', 'CAVALLO', 'TORRE', 'DRAGO', 'MARTE'],
  NATURA: ['BOSCO', 'ALBERO', 'SEME', 'FRUTTO', 'ROSA', 'GIARDINO', 'FIUME', 'SORGENTE', 'PIETRA'],
  METEO: ['VENTO', 'PIOGGIA', 'TUONO', 'NUVOLA', 'NEVE', 'FUOCO', 'VULCANO', 'CHIARO'],
  ANIMALE: ['FARFALLA', 'AQUILA', 'RAGNO', 'TIGRE', 'BALENA', 'CAVALLO', 'DRAGO', 'PIUMA'],
  MUSICA: ['PIANO', 'MUSICA', 'VIOLINO', 'TEATRO', 'CAMPANA', 'ARCO'],
  SEGRETO: ['CODICE', 'CHIAVE', 'SEGRETO', 'SPIA', 'MASCHERA', 'MISTERO', 'SIGILLO', 'LETTERA', 'OMBRA'],
  TEMPO: ['OROLOGIO', 'TEMPO', 'CLESSIDRA', 'LUNA', 'STELLA', 'NOTTE'],
  METALLO: ['FERRO', 'RAME', 'ORO', 'ARGENTO', 'SPADA', 'SCUDO', 'CHIAVE', 'MONETA', 'CAMPANA'],
  CASA: ['TAVOLO', 'PORTA', 'SPECCHIO', 'SCALA', 'TAPPETO', 'CHIAVE', 'GIARDINO', 'CAFFÈ', 'VETRO'],
  VIAGGIO: ['BUSSOLA', 'MAPPA', 'VIAGGIO', 'TRENO', 'ZAINO', 'TENDA', 'FARO', 'CORDA'],
  SCRITTURA: ['CARTA', 'LIBRO', 'PIUMA', 'INCHIOSTRO', 'SIGILLO', 'LETTERA', 'CODICE'],
  SCACCHI: ['SCACCHI', 'RE', 'REGINA', 'ALFIERE', 'TORRE', 'CAVALLO', 'DADO'],
  ARTE: ['PITTORE', 'TEATRO', 'MUSICA', 'VIOLINO', 'MARMO', 'MASCHERA', 'VENEZIA', 'PIAZZA'],
  ROCCIA: ['PIETRA', 'MARMO', 'VULCANO', 'CRISTALLO', 'DIAMANTE', 'CASTELLO', 'TORRE', 'PONTE'],
  FINANZA: ['BANCHIERE', 'MONETA', 'ORO', 'ARGENTO', 'TESORO', 'DIAMANTE', 'CARTA'],
  TAVOLA: ['CAFFÈ', 'VINO', 'TAVOLO', 'FRUTTO', 'VETRO', 'DADO', 'BUSSOLOTTO'],
  GIOCO: ['DADO', 'BUSSOLOTTO', 'SCACCHI', 'CARTA', 'ALFIERE', 'RE', 'REGINA', 'MASCHERA'],
  LUCE: ['CHIARO', 'STELLA', 'LUNA', 'FARO', 'LANTERNA', 'FUOCO', 'SPECCHIO', 'VETRO'],
  COSMO: ['MARTE', 'STELLA', 'LUNA', 'NUVOLA', 'NOTTE', 'CRISTALLO'],
  CITTA: ['VENEZIA', 'PIAZZA', 'PONTE', 'TEATRO', 'CASTELLO', 'CIMITERO', 'TORRE', 'TRENO'],
  AVVENTURA: ['CORDA', 'ZAINO', 'TENDA', 'BUSSOLA', 'MAPPA', 'LANTERNA', 'ISOLA', 'TESORO'],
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
