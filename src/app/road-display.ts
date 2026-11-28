import type { FleetUnit } from '../game/shift';
import { mapCoordinate } from '../game/geography';
import { splitPath, type Coordinate } from '../game/roads';

export { roadAnchor, type Coordinate } from '../game/roads';

export function roadView(unit: FleetUnit, time: number): { position: Coordinate; route: Coordinate[] } {
  const journey = unit.journey;
  if (!journey) return { position: mapCoordinate(unit.position), route: [] };

  const progress = (time - journey.start) / (journey.end - journey.start);
  const { remaining } = splitPath(journey.route, progress);
  return { position: remaining[0], route: remaining };
}
