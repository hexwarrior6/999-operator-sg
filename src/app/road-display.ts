import type { Position } from '../game/types';
import type { FleetUnit } from '../game/shift';
import { mapCoordinate } from '../game/geography';
import roadData from '../data/dispatch-roads.json';

export type Coordinate = [longitude: number, latitude: number];
export type RoadStop = { id: string; position: Position };

const anchors: Partial<Record<string, Coordinate>> = Object.fromEntries(
  Object.entries(roadData.anchors).map(([id, [x, y]]) => [id, [x, y]]),
);
const routes: Partial<Record<string, Coordinate[]>> = Object.fromEntries(
  Object.entries(roadData.routes).map(([id, points]) => [id, points.map(([x, y]): Coordinate => [x, y])]),
);

export function roadAnchor(id: string, position: Position): Coordinate {
  return anchors[id] ?? mapCoordinate(position);
}

function splitPath(points: Coordinate[], progress: number) {
  if (points.length < 2 || progress <= 0) return { passed: points.slice(0, 1), remaining: points };
  if (progress >= 1) return { passed: points, remaining: points.slice(-1) };
  const lengths = points.slice(1).map(([x, y], index) => Math.hypot(x - points[index][0], y - points[index][1]));
  let distance = lengths.reduce((sum, length) => sum + length, 0) * progress;
  for (let index = 0; index < lengths.length; index += 1) {
    const length = lengths[index];
    if (length > 0 && distance <= length) {
      const [x, y] = points[index];
      const [nextX, nextY] = points[index + 1];
      const ratio = distance / length;
      const position: Coordinate = [x + (nextX - x) * ratio, y + (nextY - y) * ratio];
      return { passed: [...points.slice(0, index + 1), position], remaining: [position, ...points.slice(index + 1)] };
    }
    distance -= length;
  }
  return { passed: points, remaining: points.slice(-1) };
}

function departureStop(home: Position, from: Position, stops: RoadStop[]) {
  for (const stop of stops) {
    const dx = stop.position.x - home.x;
    const dy = stop.position.y - home.y;
    const x = from.x - home.x;
    const y = from.y - home.y;
    const squared = dx * dx + dy * dy;
    if (squared === 0) continue;
    const fraction = (x * dx + y * dy) / squared;
    // The simulation publishes straight-line positions. Recover the outbound
    // progress at recall so the marker retraces the road without jumping.
    if (fraction >= -1e-8 && fraction <= 1 + 1e-8 && Math.hypot(x - dx * fraction, y - dy * fraction) < 1e-6) {
      return { id: stop.id, fraction };
    }
  }
}

export function roadView(unit: FleetUnit, time: number, stops: RoadStop[]): { position: Coordinate; route: Coordinate[] } {
  const home = roadAnchor(unit.id, unit.home);
  const journey = unit.journey;
  if (!journey) {
    const stop = stops.find(item => item.id === unit.incidentId);
    return { position: stop ? roadAnchor(stop.id, stop.position) : home, route: [] };
  }

  let route: Coordinate[] | undefined;
  if (unit.status === 'en_route' && unit.incidentId) {
    route = routes[`${unit.id}:${unit.incidentId}`];
  } else if (unit.status === 'returning') {
    const stop = departureStop(unit.home, journey.from, stops);
    if (stop && stop.fraction >= 1 - 1e-8) {
      route = routes[`${stop.id}:${unit.id}`];
    } else if (stop) {
      const outbound = routes[`${unit.id}:${stop.id}`];
      if (outbound) route = splitPath(outbound, stop.fraction).passed.reverse();
    }
  }
  if (!route?.length) return { position: mapCoordinate(unit.position), route: [] };

  const progress = (time - journey.start) / (journey.end - journey.start);
  const { remaining } = splitPath(route, progress);
  return { position: remaining[0], route: remaining };
}
