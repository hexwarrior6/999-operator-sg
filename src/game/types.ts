export type UnitType = 'police' | 'fire' | 'ambulance';
export type UnitStatus = 'available' | 'en_route' | 'on_scene' | 'returning';
export type IncidentStatus = 'reported' | 'located' | 'dispatched' | 'responding' | 'on_scene' | 'resolved' | 'failed';
export type CallStatus = 'queued' | 'active' | 'held' | 'ended';
export type IncidentCategory = 'public_safety' | 'fire' | 'medical';
export type Position = { x: number; y: number };
export interface Scenario {
  id: string; category: IncidentCategory; channel: 999 | 995;
  location: { label: string; position: Position };
  caller: { name: string; personality: string; opening: string };
  facts: { id: string; text: string; essential: boolean }[];
  requiredUnits: UnitType[]; deadlineSeconds: number; resolutionSeconds: number;
}
export interface Unit { id: string; type: UnitType; status: UnitStatus; position: Position; incidentId?: string }
