import type { Agency, Position, ResourceRequirement, ResponseUnitType, UnitDefinition, UnitView } from './types';

const agencies: Record<ResponseUnitType, Agency> = {
  police: 'SPF', traffic_police: 'SPF', ambulance: 'SCDF',
  fire: 'SCDF', red_rhino: 'SCDF', rescue: 'SCDF',
};

type Assignment = {
  incidentId: string;
  startedAtMs: number;
  arrivesAtMs: number;
  destination: Position;
};

export type FleetUnit = UnitDefinition & { assignment?: Assignment };

export function travelMs(from: Position, to: Position, speed: number) {
  return Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / speed * 1000));
}

export function onScene(unit: FleetUnit, now: number) {
  return unit.assignment !== undefined && now >= unit.assignment.arrivesAtMs;
}

function currentPosition(unit: FleetUnit, now: number): Position {
  const trip = unit.assignment;
  if (!trip) return unit.position;
  if (now >= trip.arrivesAtMs) return trip.destination;
  const progress = (now - trip.startedAtMs) / (trip.arrivesAtMs - trip.startedAtMs);
  return {
    x: unit.position.x + (trip.destination.x - unit.position.x) * progress,
    y: unit.position.y + (trip.destination.y - unit.position.y) * progress,
  };
}

export function release(unit: FleetUnit, now: number) {
  unit.position = currentPosition(unit, now);
  delete unit.assignment;
}

export function unitView(unit: FleetUnit, now: number): UnitView {
  const { id, type, base, speed, assignment } = unit;
  const { x, y } = currentPosition(unit, now);
  const common = { id, type, base, speed, agency: agencies[type], position: { x, y } };
  if (!assignment) return { ...common, status: 'available' };
  const { incidentId, arrivesAtMs, destination } = assignment;
  if (onScene(unit, now)) return { ...common, status: 'on_scene', incidentId, etaMs: 0 };
  return { ...common, status: 'en_route', incidentId, etaMs: arrivesAtMs - now, destination: { x: destination.x, y: destination.y } };
}

export function countCovered(requirements: readonly ResourceRequirement[], types: Iterable<ResponseUnitType>) {
  const counts = new Map<ResponseUnitType, number>();
  for (const type of types) counts.set(type, (counts.get(type) ?? 0) + 1);
  return requirements.reduce((sum, { type, count }) => sum + Math.min(count, counts.get(type) ?? 0), 0);
}
