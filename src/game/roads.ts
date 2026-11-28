import type { Position } from './types';
import { mapCoordinate } from './geography';
import roadData from '../data/dispatch-roads.json';

export type Coordinate = [longitude: number, latitude: number];
type RoadStop = { id: string; position: Position };

const anchors: Partial<Record<string, Coordinate>> = Object.fromEntries(
  Object.entries(roadData.anchors).map(([id, [x, y]]) => [id, [x, y]]),
);
const routes: Partial<Record<string, Coordinate[]>> = Object.fromEntries(
  Object.entries(roadData.routes).map(([id, points]) => [id, points.map(([x, y]): Coordinate => [x, y])]),
);

export function roadAnchor(id: string, position: Position): Coordinate {
  return anchors[id] ?? mapCoordinate(position);
}

function segmentLengths(points: Coordinate[]) {
  return points.slice(1).map(([x, y], index) => Math.hypot(x - points[index][0], y - points[index][1]));
}

export function roadLength(points: Coordinate[]) {
  return segmentLengths(points).reduce((sum, length) => sum + length, 0);
}

export function roadRoute(from: RoadStop, to: RoadStop): Coordinate[] {
  return routes[`${from.id}:${to.id}`] ?? [roadAnchor(from.id, from.position), roadAnchor(to.id, to.position)];
}

export function patrolRoute(unitId: string) {
  // Use the start of an existing outbound road, covering roughly 550 m from base.
  const route = Object.entries(routes).find(([key]) => key.startsWith(`${unitId}:`))?.[1];
  if (!route) return;
  const length = roadLength(route);
  if (length > 0) return splitPath(route, 0.005 / length).passed;
}

export function splitPath(points: Coordinate[], progress: number) {
  if (points.length < 2 || progress <= 0) return { passed: points.slice(0, 1), remaining: points };
  if (progress >= 1) return { passed: points, remaining: points.slice(-1) };
  const lengths = segmentLengths(points);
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
