export type ActiveView =
  | 'HOME'
  | 'TOMBOLA'
  | 'RISICO'
  | 'CODICE_SEGRETO'
  | 'MASCHERA_VENEZIANA'
  | 'CAROVANA_TRIVIA';

export type PlayerColor = 'red' | 'blue' | 'amber' | 'emerald' | 'purple' | 'cyan';

export interface TablePlayer {
  id: string;
  name: string;
  isBot: boolean;
  color: PlayerColor;
  wins: number;
}

export interface GameCatalogItem {
  id: ActiveView;
  title: string;
  subtitle: string;
  playersRange: string;
  duration: string;
  category: string;
  status: 'DISPONIBILE' | 'IN ARRIVO';
  imagePath: string;
  description: string;
  rulesSummary: string[];
}
