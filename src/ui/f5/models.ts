/** View projections only. Do not pass a campaign, credentials or raw remote state. */
export type SectorId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type Coordinate = Readonly<{
  id: string; label: string; kind: 'current' | 'visited' | 'excluded' | 'candidate';
  selectable: boolean;
}>;
export type Resource = Readonly<{ label: string; value: string; icon?: 'hull'|'fuel'|'materials'|'medical' }>;
export type Message = Readonly<{ title: string; text: string }>;
export type Choice = Readonly<{ id: string; label: string; disabled?: boolean; hint?: string }>;
export type Session = Readonly<{
  state: 'active' | 'paused' | 'disconnected' | 'aligning';
  detail?: string;
}>;
export type Galaxy = Readonly<{
  sector: SectorId; cells: readonly Coordinate[]; selected?: string;
}>;
/** Only controls explicitly admitted by the authoritative public-action allowlist. */
export type DungeonAction = Readonly<{id:string;label:string;room?:string;confirm?:boolean}>;
export type DungeonUnit = Readonly<{slot:string;player:string;name:string;room:string;actions:readonly DungeonAction[]}>;
export type CrewUniform = 'commander'|'firstOfficer'|'engineer'|'communications'|'security'|'medic'|'ensign';
export type PublicPath = Readonly<{a:string;b:string}>;
export type PublicRoom =
  | Readonly<{ visibility: 'unexplored'; id?:string; column: number; row: number }>
  | Readonly<{ visibility: 'known'; id?:string; occupants?: readonly string[]; occupantRoles?: readonly CrewUniform[]; column: number; row: number; title: string;
      hint?: string; mechanism?: 'door'|'teleport'|'trap'; enemies?: readonly string[] }>;
export type TabletScreen =
  | Readonly<{ view: 'menu'; intro: string; choices: readonly Choice[] }>
  | Readonly<{ view: 'lobby'; title: string; roomCode?: string; attendance: string;
      roster: readonly Readonly<{ name: string; status: string }>[]; choices: readonly Choice[] }>
  | Readonly<{ view: 'board'; title: string; phase: string; session: Session;
      resources: readonly Resource[]; galaxy: Galaxy; showGalaxy?: boolean; messages?: readonly Message[]; choices?: readonly Choice[] }>
  | Readonly<{ view: 'dungeon'; title: string; rooms: readonly PublicRoom[]; paths?: readonly PublicPath[]; theme?: string; units?: readonly DungeonUnit[] }>
  | Readonly<{ view: 'event' | 'log'; title: string; entries: readonly Message[] }>
  | Readonly<{ view: 'pause'; session: Session }>;

export type PhoneCharacter = Readonly<{
  id: string; name: string; role: string; symbol?: string; portrait?: number;
  stats: readonly Resource[]; equipment: readonly string[];
}>;
export type PhoneScreen =
  | Readonly<{ view: 'join'; detail?: string; submitting?: boolean }>
  | Readonly<{ view: 'terminal'; session: Session; title: string;
      characters: readonly Readonly<Pick<PhoneCharacter, 'id' | 'name' | 'role'>>[];
      selected?: PhoneCharacter; actions: readonly Choice[]; messages?: readonly Message[] }>
  | Readonly<{ view: 'pause'; session: Session }>;

export type TabletIntents = Readonly<{
  onChoice?(id: string): void;
  onSector?(sector: SectorId): void;
  onCoordinate?(id: string): void;
  onReconnect?(): void;
  onDungeonAction?(unit:DungeonUnit,action:DungeonAction):void;
}>;
export type PhoneIntents = Readonly<{
  onJoin?(input: Readonly<{ roomCode: string; name: string }>): void;
  onCharacter?(id: string): void;
  onAction?(id: string): void;
  onReconnect?(): void;
}>;
