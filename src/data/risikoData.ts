import { PlayerColor, TablePlayer } from '../types/game';

export type ContinentId =
  | 'NORD_AMERICA'
  | 'SUD_AMERICA'
  | 'EUROPA'
  | 'AFRICA'
  | 'ASIA'
  | 'OCEANIA';

export type CardSymbol = 'CANNONE' | 'FANTE' | 'CAVALIERE' | 'JOLLY';

export interface ContinentDef {
  id: ContinentId;
  name: string;
  bonus: number;
  fill: string;
  fillHover: string;
  stroke: string;
  badgeBg: string;
  textColor: string;
}

export interface TerritoryDef {
  id: string;
  name: string;
  shortName: string;
  continent: ContinentId;
  x: number;
  y: number;
  labelDx?: number;
  labelDy?: number;
  path: string;
  neighbors: string[];
}

export interface TerritoryCardDef {
  id: string;
  territoryId: string | null;
  title: string;
  continent: ContinentId | null;
  symbol: CardSymbol;
}

export interface TerritoryState {
  ownerId: string;
  armies: number;
}

export interface OfficialObjectiveDef {
  id: string;
  title: string;
  shortGoal: string;
  description: string;
  kind: 'TERRITORIES' | 'CONTINENTS' | 'DESTROY_COLOR';
  targetColor?: PlayerColor;
  requiredContinents?: ContinentId[];
  plusAnyThirdContinent?: boolean;
  minTerritories?: number;
  minArmiesPerTerritory?: number;
}

export interface TrisEvaluation {
  valid: boolean;
  bonus: number;
  ownedBonus: number;
  totalBonus: number;
  label: string;
  ownedMatches: string[];
}

export interface DicePairOutcome {
  attack: number;
  defense: number;
  winner: 'ATTACK' | 'DEFENSE';
}

export interface DiceCombatResult {
  attackerId: string;
  defenderId: string;
  attackerName: string;
  defenderName: string;
  attackerColor: PlayerColor;
  defenderColor: PlayerColor;
  fromTerritoryId: string;
  toTerritoryId: string;
  fromTerritoryName: string;
  toTerritoryName: string;
  attackDice: number[];
  defenseDice: number[];
  pairs: DicePairOutcome[];
  attackerLosses: number;
  defenderLosses: number;
  conquered: boolean;
  eliminatedDefender: boolean;
}

export const PLAYER_COLOR_LABELS: Record<PlayerColor, string> = {
  red: 'Rosse',
  blue: 'Blu',
  amber: 'Gialle',
  emerald: 'Verdi',
  purple: 'Viola',
  cyan: 'Azzurre',
};

export const CONTINENTS: Record<ContinentId, ContinentDef> = {
  NORD_AMERICA: {
    id: 'NORD_AMERICA',
    name: 'Nord America',
    bonus: 5,
    fill: '#e3bf72',
    fillHover: '#edd08c',
    stroke: '#6e4e1c',
    badgeBg: 'bg-amber-700/25 border-amber-600/50 text-amber-200',
    textColor: '#7c4d0f',
  },
  SUD_AMERICA: {
    id: 'SUD_AMERICA',
    name: 'Sud America',
    bonus: 2,
    fill: '#c2cfa0',
    fillHover: '#d2ddb3',
    stroke: '#4e5d2c',
    badgeBg: 'bg-lime-800/25 border-lime-600/50 text-lime-200',
    textColor: '#3e521b',
  },
  EUROPA: {
    id: 'EUROPA',
    name: 'Europa',
    bonus: 5,
    fill: '#b8c8d8',
    fillHover: '#cad8e6',
    stroke: '#3a4f66',
    badgeBg: 'bg-sky-800/25 border-sky-500/50 text-sky-200',
    textColor: '#253f59',
  },
  AFRICA: {
    id: 'AFRICA',
    name: 'Africa',
    bonus: 3,
    fill: '#dfb17e',
    fillHover: '#ebc294',
    stroke: '#75461f',
    badgeBg: 'bg-orange-800/25 border-orange-500/50 text-orange-200',
    textColor: '#6d3912',
  },
  ASIA: {
    id: 'ASIA',
    name: 'Asia',
    bonus: 7,
    fill: '#c5d6a7',
    fillHover: '#d5e4ba',
    stroke: '#495f2b',
    badgeBg: 'bg-emerald-800/25 border-emerald-500/50 text-emerald-200',
    textColor: '#324d18',
  },
  OCEANIA: {
    id: 'OCEANIA',
    name: 'Oceania',
    bonus: 2,
    fill: '#ddb2a5',
    fillHover: '#e8c4b8',
    stroke: '#754033',
    badgeBg: 'bg-rose-800/25 border-rose-500/50 text-rose-200',
    textColor: '#6b2f22',
  },
};

export const CONTINENT_ORDER: ContinentId[] = [
  'NORD_AMERICA',
  'SUD_AMERICA',
  'EUROPA',
  'AFRICA',
  'ASIA',
  'OCEANIA',
];

// 42 Territori Ufficiali RisiKo! — Coordinate calibrate sulla mappa illustrata 1200x675
const RAW_TERRITORIES: TerritoryDef[] = [
  // --- NORD AMERICA (9) ---
  {
    id: 'alaska',
    name: 'Alaska',
    shortName: 'Alaska',
    continent: 'NORD_AMERICA',
    x: 90,
    y: 162,
    path: '',
    neighbors: ['territori_nord_ovest', 'alberta', 'kamchatka'],
  },
  {
    id: 'territori_nord_ovest',
    name: 'Territori del Nord-Ovest',
    shortName: 'Nord-Ovest',
    continent: 'NORD_AMERICA',
    x: 200,
    y: 146,
    path: '',
    neighbors: ['alaska', 'alberta', 'ontario', 'groenlandia'],
  },
  {
    id: 'groenlandia',
    name: 'Groenlandia',
    shortName: 'Groenlandia',
    continent: 'NORD_AMERICA',
    x: 428,
    y: 100,
    path: '',
    neighbors: ['territori_nord_ovest', 'ontario', 'quebec', 'islanda'],
  },
  {
    id: 'alberta',
    name: 'Alberta',
    shortName: 'Alberta',
    continent: 'NORD_AMERICA',
    x: 184,
    y: 210,
    labelDx: -6,
    path: '',
    neighbors: ['alaska', 'territori_nord_ovest', 'ontario', 'stati_uniti_occ'],
  },
  {
    id: 'ontario',
    name: 'Ontario',
    shortName: 'Ontario',
    continent: 'NORD_AMERICA',
    x: 262,
    y: 214,
    path: '',
    neighbors: ['territori_nord_ovest', 'groenlandia', 'alberta', 'quebec', 'stati_uniti_occ', 'stati_uniti_ori'],
  },
  {
    id: 'quebec',
    name: 'Quebec',
    shortName: 'Quebec',
    continent: 'NORD_AMERICA',
    x: 342,
    y: 218,
    labelDx: 6,
    path: '',
    neighbors: ['groenlandia', 'ontario', 'stati_uniti_ori'],
  },
  {
    id: 'stati_uniti_occ',
    name: 'Stati Uniti Occidentali',
    shortName: 'USA Ovest',
    continent: 'NORD_AMERICA',
    x: 206,
    y: 274,
    labelDx: -8,
    path: '',
    neighbors: ['alberta', 'ontario', 'stati_uniti_ori', 'america_centrale'],
  },
  {
    id: 'stati_uniti_ori',
    name: 'Stati Uniti Orientali',
    shortName: 'USA Est',
    continent: 'NORD_AMERICA',
    x: 292,
    y: 280,
    labelDx: 8,
    path: '',
    neighbors: ['ontario', 'quebec', 'stati_uniti_occ', 'america_centrale'],
  },
  {
    id: 'america_centrale',
    name: 'America Centrale',
    shortName: 'Am. Centrale',
    continent: 'NORD_AMERICA',
    x: 246,
    y: 344,
    labelDx: -8,
    path: '',
    neighbors: ['stati_uniti_occ', 'stati_uniti_ori', 'venezuela'],
  },

  // --- SUD AMERICA (4) ---
  {
    id: 'venezuela',
    name: 'Venezuela',
    shortName: 'Venezuela',
    continent: 'SUD_AMERICA',
    x: 352,
    y: 406,
    path: '',
    neighbors: ['america_centrale', 'peru', 'brasile'],
  },
  {
    id: 'peru',
    name: 'Perù',
    shortName: 'Perù',
    continent: 'SUD_AMERICA',
    x: 340,
    y: 480,
    labelDx: -10,
    path: '',
    neighbors: ['venezuela', 'brasile', 'argentina'],
  },
  {
    id: 'brasile',
    name: 'Brasile',
    shortName: 'Brasile',
    continent: 'SUD_AMERICA',
    x: 412,
    y: 468,
    labelDx: 6,
    path: '',
    neighbors: ['venezuela', 'peru', 'argentina', 'africa_nord'],
  },
  {
    id: 'argentina',
    name: 'Argentina',
    shortName: 'Argentina',
    continent: 'SUD_AMERICA',
    x: 358,
    y: 560,
    path: '',
    neighbors: ['peru', 'brasile'],
  },

  // --- EUROPA (7) ---
  {
    id: 'islanda',
    name: 'Islanda',
    shortName: 'Islanda',
    continent: 'EUROPA',
    x: 508,
    y: 155,
    path: '',
    neighbors: ['groenlandia', 'scandinavia', 'gran_bretagna'],
  },
  {
    id: 'scandinavia',
    name: 'Scandinavia',
    shortName: 'Scandinavia',
    continent: 'EUROPA',
    x: 634,
    y: 150,
    path: '',
    neighbors: ['islanda', 'gran_bretagna', 'europa_sett', 'ucraina'],
  },
  {
    id: 'gran_bretagna',
    name: 'Gran Bretagna',
    shortName: 'G. Bretagna',
    continent: 'EUROPA',
    x: 554,
    y: 212,
    labelDx: -14,
    labelDy: -3,
    path: '',
    neighbors: ['islanda', 'scandinavia', 'europa_sett', 'europa_occ'],
  },
  {
    id: 'europa_occ',
    name: 'Europa Occidentale',
    shortName: 'Eur. Occ.',
    continent: 'EUROPA',
    x: 562,
    y: 268,
    labelDx: -14,
    path: '',
    neighbors: ['gran_bretagna', 'europa_sett', 'europa_mer', 'africa_nord'],
  },
  {
    id: 'europa_sett',
    name: 'Europa Settentrionale',
    shortName: 'Eur. Sett.',
    continent: 'EUROPA',
    x: 626,
    y: 228,
    path: '',
    neighbors: ['scandinavia', 'gran_bretagna', 'europa_occ', 'europa_mer', 'ucraina'],
  },
  {
    id: 'europa_mer',
    name: 'Europa Meridionale',
    shortName: 'Eur. Mer.',
    continent: 'EUROPA',
    x: 644,
    y: 280,
    labelDx: 8,
    path: '',
    neighbors: ['europa_occ', 'europa_sett', 'ucraina', 'africa_nord', 'egitto', 'medio_oriente'],
  },
  {
    id: 'ucraina',
    name: 'Ucraina',
    shortName: 'Ucraina',
    continent: 'EUROPA',
    x: 702,
    y: 212,
    path: '',
    neighbors: ['scandinavia', 'europa_sett', 'europa_mer', 'urali', 'afghanistan', 'medio_oriente'],
  },

  // --- AFRICA (6) ---
  {
    id: 'africa_nord',
    name: 'Africa del Nord',
    shortName: 'Africa Nord',
    continent: 'AFRICA',
    x: 578,
    y: 364,
    path: '',
    neighbors: ['brasile', 'europa_occ', 'europa_mer', 'egitto', 'africa_ori', 'congo'],
  },
  {
    id: 'egitto',
    name: 'Egitto',
    shortName: 'Egitto',
    continent: 'AFRICA',
    x: 652,
    y: 348,
    path: '',
    neighbors: ['europa_mer', 'medio_oriente', 'africa_nord', 'africa_ori'],
  },
  {
    id: 'congo',
    name: 'Congo',
    shortName: 'Congo',
    continent: 'AFRICA',
    x: 628,
    y: 444,
    labelDx: -6,
    path: '',
    neighbors: ['africa_nord', 'africa_ori', 'africa_sud'],
  },
  {
    id: 'africa_ori',
    name: 'Africa Orientale',
    shortName: 'Africa Est',
    continent: 'AFRICA',
    x: 696,
    y: 422,
    labelDx: 6,
    path: '',
    neighbors: ['egitto', 'medio_oriente', 'africa_nord', 'congo', 'africa_sud', 'madagascar'],
  },
  {
    id: 'africa_sud',
    name: 'Africa del Sud',
    shortName: 'Sud Africa',
    continent: 'AFRICA',
    x: 646,
    y: 514,
    path: '',
    neighbors: ['congo', 'africa_ori', 'madagascar'],
  },
  {
    id: 'madagascar',
    name: 'Madagascar',
    shortName: 'Madagascar',
    continent: 'AFRICA',
    x: 722,
    y: 496,
    labelDx: 10,
    path: '',
    neighbors: ['africa_ori', 'africa_sud'],
  },

  // --- ASIA (12) ---
  {
    id: 'urali',
    name: 'Urali',
    shortName: 'Urali',
    continent: 'ASIA',
    x: 786,
    y: 182,
    path: '',
    neighbors: ['ucraina', 'siberia', 'afghanistan', 'cina'],
  },
  {
    id: 'siberia',
    name: 'Siberia',
    shortName: 'Siberia',
    continent: 'ASIA',
    x: 864,
    y: 146,
    path: '',
    neighbors: ['urali', 'jacuzia', 'cita', 'mongolia', 'cina'],
  },
  {
    id: 'jacuzia',
    name: 'Jacuzia',
    shortName: 'Jacuzia',
    continent: 'ASIA',
    x: 948,
    y: 132,
    path: '',
    neighbors: ['siberia', 'cita', 'kamchatka'],
  },
  {
    id: 'cita',
    name: 'Cita',
    shortName: 'Cita',
    continent: 'ASIA',
    x: 942,
    y: 202,
    path: '',
    neighbors: ['siberia', 'jacuzia', 'kamchatka', 'mongolia'],
  },
  {
    id: 'kamchatka',
    name: 'Kamchatka',
    shortName: 'Kamchatka',
    continent: 'ASIA',
    x: 1082,
    y: 158,
    path: '',
    neighbors: ['jacuzia', 'cita', 'mongolia', 'giappone', 'alaska'],
  },
  {
    id: 'mongolia',
    name: 'Mongolia',
    shortName: 'Mongolia',
    continent: 'ASIA',
    x: 956,
    y: 256,
    path: '',
    neighbors: ['siberia', 'cita', 'kamchatka', 'giappone', 'cina'],
  },
  {
    id: 'giappone',
    name: 'Giappone',
    shortName: 'Giappone',
    continent: 'ASIA',
    x: 1030,
    y: 274,
    labelDx: 14,
    path: '',
    neighbors: ['kamchatka', 'mongolia'],
  },
  {
    id: 'afghanistan',
    name: 'Afghanistan',
    shortName: 'Afghanistan',
    continent: 'ASIA',
    x: 774,
    y: 266,
    path: '',
    neighbors: ['ucraina', 'urali', 'cina', 'india', 'medio_oriente'],
  },
  {
    id: 'medio_oriente',
    name: 'Medio Oriente',
    shortName: 'Medio Oriente',
    continent: 'ASIA',
    x: 720,
    y: 344,
    path: '',
    neighbors: ['europa_mer', 'ucraina', 'afghanistan', 'india', 'egitto', 'africa_ori'],
  },
  {
    id: 'india',
    name: 'India',
    shortName: 'India',
    continent: 'ASIA',
    x: 830,
    y: 350,
    path: '',
    neighbors: ['medio_oriente', 'afghanistan', 'cina', 'siam'],
  },
  {
    id: 'cina',
    name: 'Cina',
    shortName: 'Cina',
    continent: 'ASIA',
    x: 910,
    y: 312,
    path: '',
    neighbors: ['urali', 'siberia', 'mongolia', 'afghanistan', 'india', 'siam'],
  },
  {
    id: 'siam',
    name: 'Siam',
    shortName: 'Siam',
    continent: 'ASIA',
    x: 906,
    y: 374,
    path: '',
    neighbors: ['india', 'cina', 'indonesia'],
  },

  // --- OCEANIA (4) ---
  {
    id: 'indonesia',
    name: 'Indonesia',
    shortName: 'Indonesia',
    continent: 'OCEANIA',
    x: 938,
    y: 436,
    path: '',
    neighbors: ['siam', 'nuova_guinea', 'australia_occ'],
  },
  {
    id: 'nuova_guinea',
    name: 'Nuova Guinea',
    shortName: 'Nuova Guinea',
    continent: 'OCEANIA',
    x: 1036,
    y: 446,
    labelDx: 8,
    path: '',
    neighbors: ['indonesia', 'australia_occ', 'australia_ori'],
  },
  {
    id: 'australia_occ',
    name: 'Australia Occidentale',
    shortName: 'Austr. Ovest',
    continent: 'OCEANIA',
    x: 978,
    y: 526,
    labelDx: -10,
    path: '',
    neighbors: ['indonesia', 'nuova_guinea', 'australia_ori'],
  },
  {
    id: 'australia_ori',
    name: 'Australia Orientale',
    shortName: 'Austr. Est',
    continent: 'OCEANIA',
    x: 1046,
    y: 534,
    labelDx: 10,
    path: '',
    neighbors: ['nuova_guinea', 'australia_occ'],
  },
];

// Garantisce simmetria al 100% su tutte le 42 frontiere
export const TERRITORIES: TerritoryDef[] = RAW_TERRITORIES.map((t) => {
  const sym = new Set(t.neighbors);
  for (const other of RAW_TERRITORIES) {
    if (other.neighbors.includes(t.id)) {
      sym.add(other.id);
    }
  }
  return { ...t, neighbors: Array.from(sym) };
});

export const TERRITORY_MAP: Record<string, TerritoryDef> = Object.fromEntries(
  TERRITORIES.map((t) => [t.id, t])
);

// Rotte Marittime Esplicite (disegnate con arco tratteggiato da cartografia d'epoca)
export const SEA_ROUTES: Array<{ from: string; to: string; wrap?: boolean }> = [
  { from: 'alaska', to: 'kamchatka', wrap: true },
  { from: 'groenlandia', to: 'territori_nord_ovest' },
  { from: 'groenlandia', to: 'ontario' },
  { from: 'groenlandia', to: 'quebec' },
  { from: 'groenlandia', to: 'islanda' },
  { from: 'islanda', to: 'gran_bretagna' },
  { from: 'islanda', to: 'scandinavia' },
  { from: 'gran_bretagna', to: 'scandinavia' },
  { from: 'gran_bretagna', to: 'europa_sett' },
  { from: 'gran_bretagna', to: 'europa_occ' },
  { from: 'brasile', to: 'africa_nord' },
  { from: 'europa_occ', to: 'africa_nord' },
  { from: 'europa_mer', to: 'africa_nord' },
  { from: 'europa_mer', to: 'egitto' },
  { from: 'africa_ori', to: 'madagascar' },
  { from: 'africa_sud', to: 'madagascar' },
  { from: 'kamchatka', to: 'giappone' },
  { from: 'mongolia', to: 'giappone' },
  { from: 'siam', to: 'indonesia' },
  { from: 'indonesia', to: 'nuova_guinea' },
  { from: 'indonesia', to: 'australia_occ' },
  { from: 'nuova_guinea', to: 'australia_occ' },
  { from: 'nuova_guinea', to: 'australia_ori' },
];

// Mazzo Ufficiale di 44 Carte Territorio: 14 Cannoni, 14 Fanti, 14 Cavalieri + 2 Jolly
const SYMBOLS_CYCLE: Exclude<CardSymbol, 'JOLLY'>[] = ['CANNONE', 'FANTE', 'CAVALIERE'];

export const TERRITORY_CARDS: TerritoryCardDef[] = [
  ...TERRITORIES.map((t, idx) => ({
    id: `card_${t.id}`,
    territoryId: t.id,
    title: t.name,
    continent: t.continent,
    symbol: SYMBOLS_CYCLE[idx % 3],
  })),
  {
    id: 'card_jolly_1',
    territoryId: null,
    title: 'Carta Jolly · I',
    continent: null,
    symbol: 'JOLLY',
  },
  {
    id: 'card_jolly_2',
    territoryId: null,
    title: 'Carta Jolly · II',
    continent: null,
    symbol: 'JOLLY',
  },
];

export const TERRITORY_CARD_MAP: Record<string, TerritoryCardDef> = Object.fromEntries(
  TERRITORY_CARDS.map((c) => [c.id, c])
);

// Mazzo Ufficiale delle 14 Carte Obiettivo Segreto RisiKo!
export const OFFICIAL_OBJECTIVES: OfficialObjectiveDef[] = [
  {
    id: 'obj_24_terr',
    title: '24 Territori',
    shortGoal: 'Conquista 24 territori',
    description: 'Conquistare almeno 24 territori sulla mappa mondiale.',
    kind: 'TERRITORIES',
    minTerritories: 24,
    minArmiesPerTerritory: 1,
  },
  {
    id: 'obj_18_presidiati',
    title: '18 Territori Presidiati',
    shortGoal: '18 territori con 2+ armate',
    description: 'Conquistare almeno 18 territori e presidiarli con almeno 2 armate ciascuno.',
    kind: 'TERRITORIES',
    minTerritories: 18,
    minArmiesPerTerritory: 2,
  },
  {
    id: 'obj_eu_sa_third',
    title: 'Europa, Sud America + 3° Continente',
    shortGoal: 'Europa + Sud America + 1 altro',
    description:
      'Conquistare la totalità di Europa, Sud America e di un terzo continente a tua scelta.',
    kind: 'CONTINENTS',
    requiredContinents: ['EUROPA', 'SUD_AMERICA'],
    plusAnyThirdContinent: true,
  },
  {
    id: 'obj_eu_oc_third',
    title: 'Europa, Oceania + 3° Continente',
    shortGoal: 'Europa + Oceania + 1 altro',
    description:
      'Conquistare la totalità di Europa, Oceania e di un terzo continente a tua scelta.',
    kind: 'CONTINENTS',
    requiredContinents: ['EUROPA', 'OCEANIA'],
    plusAnyThirdContinent: true,
  },
  {
    id: 'obj_na_af',
    title: 'Nord America e Africa',
    shortGoal: 'Nord America + Africa',
    description: 'Conquistare la totalità del Nord America e dell’Africa.',
    kind: 'CONTINENTS',
    requiredContinents: ['NORD_AMERICA', 'AFRICA'],
  },
  {
    id: 'obj_na_oc',
    title: 'Nord America e Oceania',
    shortGoal: 'Nord America + Oceania',
    description: 'Conquistare la totalità del Nord America e dell’Oceania.',
    kind: 'CONTINENTS',
    requiredContinents: ['NORD_AMERICA', 'OCEANIA'],
  },
  {
    id: 'obj_as_sa',
    title: 'Asia e Sud America',
    shortGoal: 'Asia + Sud America',
    description: 'Conquistare la totalità di Asia e Sud America.',
    kind: 'CONTINENTS',
    requiredContinents: ['ASIA', 'SUD_AMERICA'],
  },
  {
    id: 'obj_as_af',
    title: 'Asia e Africa',
    shortGoal: 'Asia + Africa',
    description: 'Conquistare la totalità di Asia e Africa.',
    kind: 'CONTINENTS',
    requiredContinents: ['ASIA', 'AFRICA'],
  },
  {
    id: 'obj_destroy_red',
    title: 'Distruggi le Armate Rosse',
    shortGoal: 'Elimina il Rosso (o 24 terr.)',
    description:
      'Distruggere completamente le armate Rosse. Se sono le tue, non sono in gioco o le elimina un altro giocatore: conquista 24 territori.',
    kind: 'DESTROY_COLOR',
    targetColor: 'red',
  },
  {
    id: 'obj_destroy_blue',
    title: 'Distruggi le Armate Blu',
    shortGoal: 'Elimina il Blu (o 24 terr.)',
    description:
      'Distruggere completamente le armate Blu. Se sono le tue, non sono in gioco o le elimina un altro giocatore: conquista 24 territori.',
    kind: 'DESTROY_COLOR',
    targetColor: 'blue',
  },
  {
    id: 'obj_destroy_amber',
    title: 'Distruggi le Armate Gialle',
    shortGoal: 'Elimina il Giallo (o 24 terr.)',
    description:
      'Distruggere completamente le armate Gialle. Se sono le tue, non sono in gioco o le elimina un altro giocatore: conquista 24 territori.',
    kind: 'DESTROY_COLOR',
    targetColor: 'amber',
  },
  {
    id: 'obj_destroy_emerald',
    title: 'Distruggi le Armate Verdi',
    shortGoal: 'Elimina il Verde (o 24 terr.)',
    description:
      'Distruggere completamente le armate Verdi. Se sono le tue, non sono in gioco o le elimina un altro giocatore: conquista 24 territori.',
    kind: 'DESTROY_COLOR',
    targetColor: 'emerald',
  },
  {
    id: 'obj_destroy_purple',
    title: 'Distruggi le Armate Viola',
    shortGoal: 'Elimina il Viola (o 24 terr.)',
    description:
      'Distruggere completamente le armate Viola. Se sono le tue, non sono in gioco o le elimina un altro giocatore: conquista 24 territori.',
    kind: 'DESTROY_COLOR',
    targetColor: 'purple',
  },
  {
    id: 'obj_destroy_cyan',
    title: 'Distruggi le Armate Azzurre',
    shortGoal: 'Elimina l’Azzurro (o 24 terr.)',
    description:
      'Distruggere completamente le armate Azzurre. Se sono le tue, non sono in gioco o le elimina un altro giocatore: conquista 24 territori.',
    kind: 'DESTROY_COLOR',
    targetColor: 'cyan',
  },
];

export const OBJECTIVE_MAP: Record<string, OfficialObjectiveDef> = Object.fromEntries(
  OFFICIAL_OBJECTIVES.map((o) => [o.id, o])
);

// Armate iniziali ufficiali RisiKo! per numero di giocatori
export function getInitialArmiesForPlayerCount(playerCount: number): number {
  if (playerCount <= 2) return 40;
  if (playerCount === 3) return 35;
  if (playerCount === 4) return 30;
  if (playerCount === 5) return 25;
  return 20;
}

export function getOwnedTerritories(
  playerId: string,
  territories: Record<string, TerritoryState>
): string[] {
  return Object.keys(territories).filter((id) => territories[id]?.ownerId === playerId);
}

export function getControlledContinents(
  playerId: string,
  territories: Record<string, TerritoryState>
): ContinentId[] {
  return CONTINENT_ORDER.filter((cId) => {
    const inCont = TERRITORIES.filter((t) => t.continent === cId);
    return inCont.length > 0 && inCont.every((t) => territories[t.id]?.ownerId === playerId);
  });
}

export interface ReinforcementBreakdown {
  territoryBonus: number;
  continentBonuses: { continent: ContinentDef; bonus: number }[];
  total: number;
}

// Regola Ufficiale RisiKo!: floor(territori / 3) (minimo 3) + bonus continenti completi
export function calculateTurnReinforcements(
  playerId: string,
  territories: Record<string, TerritoryState>
): ReinforcementBreakdown {
  const ownedCount = getOwnedTerritories(playerId, territories).length;
  const territoryBonus = Math.max(3, Math.floor(ownedCount / 3));
  const controlled = getControlledContinents(playerId, territories);
  const continentBonuses = controlled.map((cId) => ({
    continent: CONTINENTS[cId],
    bonus: CONTINENTS[cId].bonus,
  }));
  const contSum = continentBonuses.reduce((acc, item) => acc + item.bonus, 0);
  return {
    territoryBonus,
    continentBonuses,
    total: territoryBonus + contSum,
  };
}

// Valutatore Ufficiale Tris Carte RisiKo!:
// 3 Cannoni = +4 | 3 Fanti = +6 | 3 Cavalieri = +8 | 3 Diversi = +10 | 1 Jolly + 2 Uguali = +12
// +2 armate extra per ogni carta di un territorio attualmente posseduto dal giocatore!
export function evaluateTrisCombination(
  cardIds: string[],
  ownedTerritoryIds: Set<string>
): TrisEvaluation {
  if (cardIds.length !== 3) {
    return { valid: false, bonus: 0, ownedBonus: 0, totalBonus: 0, label: 'Seleziona 3 carte', ownedMatches: [] };
  }
  const cards = cardIds.map((id) => TERRITORY_CARD_MAP[id]).filter(Boolean);
  if (cards.length !== 3) {
    return { valid: false, bonus: 0, ownedBonus: 0, totalBonus: 0, label: 'Carte non valide', ownedMatches: [] };
  }

  const symbols = cards.map((c) => c.symbol);
  const jollyCount = symbols.filter((s) => s === 'JOLLY').length;
  const regular = symbols.filter((s): s is Exclude<CardSymbol, 'JOLLY'> => s !== 'JOLLY');

  let bonus = 0;
  let label = 'Combinazione non valida';

  if (jollyCount === 0) {
    if (regular.every((s) => s === 'CANNONE')) {
      bonus = 4;
      label = 'Tris 3 Cannoni (+4)';
    } else if (regular.every((s) => s === 'FANTE')) {
      bonus = 6;
      label = 'Tris 3 Fanti (+6)';
    } else if (regular.every((s) => s === 'CAVALIERE')) {
      bonus = 8;
      label = 'Tris 3 Cavalieri (+8)';
    } else if (new Set(regular).size === 3) {
      bonus = 10;
      label = 'Tris Misto: Cannone + Fante + Cavaliere (+10)';
    }
  } else if (jollyCount === 1 && regular.length === 2 && regular[0] === regular[1]) {
    bonus = 12;
    label = `Tris con Jolly + 2 ${regular[0] === 'CANNONE' ? 'Cannoni' : regular[0] === 'FANTE' ? 'Fanti' : 'Cavalieri'} (+12)`;
  }

  if (bonus === 0) {
    return {
      valid: false,
      bonus: 0,
      ownedBonus: 0,
      totalBonus: 0,
      label: 'Serve: 3 uguali, 3 diversi, oppure 1 Jolly + 2 uguali',
      ownedMatches: [],
    };
  }

  const ownedMatches = cards
    .filter((c) => c.territoryId && ownedTerritoryIds.has(c.territoryId))
    .map((c) => c.title);
  const ownedBonus = ownedMatches.length * 2;

  return {
    valid: true,
    bonus,
    ownedBonus,
    totalBonus: bonus + ownedBonus,
    label,
    ownedMatches,
  };
}

export function findBestTrisInHand(
  handIds: string[],
  ownedTerritoryIds: Set<string>
): { cardIds: string[]; evaluation: TrisEvaluation } | null {
  if (handIds.length < 3) return null;
  let best: { cardIds: string[]; evaluation: TrisEvaluation } | null = null;
  for (let i = 0; i < handIds.length - 2; i++) {
    for (let j = i + 1; j < handIds.length - 1; j++) {
      for (let k = j + 1; k < handIds.length; k++) {
        const combo = [handIds[i], handIds[j], handIds[k]];
        const ev = evaluateTrisCombination(combo, ownedTerritoryIds);
        if (ev.valid && (!best || ev.totalBonus > best.evaluation.totalBonus)) {
          best = { cardIds: combo, evaluation: ev };
        }
      }
    }
  }
  return best;
}

// Verifica Ufficiale dell'Obiettivo Segreto (include fallback automatico a 24 territori)
export function checkObjectiveStatus(
  objectiveId: string | undefined,
  playerId: string,
  players: TablePlayer[],
  territories: Record<string, TerritoryState>,
  eliminatedBy: Record<string, string>
): { fulfilled: boolean; progressText: string; isFallback24: boolean } {
  const ownedIds = getOwnedTerritories(playerId, territories);
  const ownedCount = ownedIds.length;
  const totalTerritories = TERRITORIES.length;

  // Vittoria assoluta: conquista totale del mondo
  if (ownedCount === totalTerritories && totalTerritories > 0) {
    return { fulfilled: true, progressText: 'Conquista Totale (42/42)!', isFallback24: false };
  }

  if (!objectiveId) {
    return { fulfilled: false, progressText: `${ownedCount}/24 territori`, isFallback24: false };
  }

  const obj = OBJECTIVE_MAP[objectiveId];
  if (!obj) {
    return { fulfilled: false, progressText: `${ownedCount}/24 territori`, isFallback24: false };
  }

  if (obj.kind === 'TERRITORIES') {
    const minArmies = obj.minArmiesPerTerritory ?? 1;
    const targetCount = obj.minTerritories ?? 24;
    const qualified = ownedIds.filter((id) => (territories[id]?.armies ?? 0) >= minArmies).length;
    return {
      fulfilled: qualified >= targetCount,
      progressText:
        minArmies >= 2
          ? `${qualified}/${targetCount} territori con 2+ armate`
          : `${qualified}/${targetCount} territori`,
      isFallback24: false,
    };
  }

  if (obj.kind === 'CONTINENTS') {
    const controlled = getControlledContinents(playerId, territories);
    const req = obj.requiredContinents ?? [];
    const hasRequired = req.every((c) => controlled.includes(c));
    if (obj.plusAnyThirdContinent) {
      const extraContinents = controlled.filter((c) => !req.includes(c));
      const fulfilled = hasRequired && extraContinents.length >= 1;
      return {
        fulfilled,
        progressText: `${controlled.length}/3 continenti richiesti (${req
          .map((c) => `${CONTINENTS[c].name}${controlled.includes(c) ? ' ✓' : ''}`)
          .join(', ')} + 1 altro)`,
        isFallback24: false,
      };
    }
    return {
      fulfilled: hasRequired,
      progressText: req
        .map((c) => `${CONTINENTS[c].name}${controlled.includes(c) ? ' ✓' : ''}`)
        .join(' · '),
      isFallback24: false,
    };
  }

  // DESTROY_COLOR con regola ufficiale di ripiego a 24 territori
  const targetPlayer = players.find((p) => p.color === obj.targetColor);
  const needsFallback =
    !targetPlayer ||
    targetPlayer.id === playerId ||
    (eliminatedBy[targetPlayer.id] && eliminatedBy[targetPlayer.id] !== playerId);

  if (needsFallback) {
    return {
      fulfilled: ownedCount >= 24,
      progressText: `Obiettivo di ripiego: ${ownedCount}/24 territori`,
      isFallback24: true,
    };
  }

  const targetRemaining = getOwnedTerritories(targetPlayer.id, territories).length;
  const fulfilled = targetRemaining === 0 && eliminatedBy[targetPlayer.id] === playerId;
  return {
    fulfilled,
    progressText:
      targetRemaining === 0
        ? `Armate ${PLAYER_COLOR_LABELS[obj.targetColor!]} eliminate!`
        : `${targetPlayer.name} ha ancora ${targetRemaining} territori`,
    isFallback24: false,
  };
}

// Regola Ufficiale RisiKo! Dadi: Attacco 1-3 dadi rossi vs Difesa 1-3 dadi blu (parità vince la difesa)
export function resolveOfficialDiceCombat(
  attackDiceRaw: number[],
  defenseDiceRaw: number[]
): {
  attackDice: number[];
  defenseDice: number[];
  pairs: DicePairOutcome[];
  attackerLosses: number;
  defenderLosses: number;
} {
  const attackDice = [...attackDiceRaw].sort((a, b) => b - a);
  const defenseDice = [...defenseDiceRaw].sort((a, b) => b - a);
  const comparisons = Math.min(attackDice.length, defenseDice.length);

  const pairs: DicePairOutcome[] = [];
  let attackerLosses = 0;
  let defenderLosses = 0;

  for (let i = 0; i < comparisons; i++) {
    if (attackDice[i] > defenseDice[i]) {
      defenderLosses += 1;
      pairs.push({ attack: attackDice[i], defense: defenseDice[i], winner: 'ATTACK' });
    } else {
      attackerLosses += 1;
      pairs.push({ attack: attackDice[i], defense: defenseDice[i], winner: 'DEFENSE' });
    }
  }

  return { attackDice, defenseDice, pairs, attackerLosses, defenderLosses };
}

export function shuffleArray<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
