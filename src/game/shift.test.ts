import { deepStrictEqual, equal, notDeepStrictEqual, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { knownResponse } from './intake';
import { roadView } from '../app/road-display';
import { roadAnchor } from './roads';
import { createShift, reduceShift, scenarioFor, type Shift } from './shift';

function tick(shift: Shift, seconds = 1) {
  for (let index = 0; index < seconds; index++) shift = reduceShift(shift, { type: 'tick' });
  return shift;
}

function vehicle(shift: Shift, id = 'F-06') {
  const unit = shift.units.find(item => item.id === id);
  ok(unit);
  return unit;
}

function locateFire(shift: Shift) {
  const answered = reduceShift(shift, { type: 'answer', id: 'F-101' });
  return ['area', 'landmark', 'location'].reduce((state, question) =>
    reduceShift(state, { type: 'ask', id: 'F-101', question }), answered);
}

test('location and service needs emerge independently as the caller discloses facts', () => {
  const started = reduceShift(createShift(), { type: 'start' });
  let shift = reduceShift(started, { type: 'answer', id: 'F-101' });
  const ask = (question: string) => reduceShift(shift, { type: 'ask', id: 'F-101', question });
  equal(ask('location'), shift);
  shift = ask('breathing');
  deepStrictEqual(knownResponse(scenarioFor('F-101'), shift.incidents[0].answers), ['ambulance']);
  shift = ask('area');
  equal(shift.incidents[0].located, false);
  equal(ask('location'), shift);
  shift = ask('landmark');
  equal(shift.incidents[0].located, false);
  shift = ask('location');
  equal(shift.incidents[0].located, true);
  shift = ask('smoke');
  deepStrictEqual(knownResponse(scenarioFor('F-101'), shift.incidents[0].answers), ['fire', 'ambulance']);
});

test('all fleet markers move on patrol after the shift starts and pause with the game clock', () => {
  const started = reduceShift(createShift(), { type: 'start' });
  const patrolling = tick(started, 5);

  for (const unit of patrolling.units) {
    equal(unit.status, 'available');
    equal(unit.journey, undefined);
    notDeepStrictEqual(roadView(unit, patrolling.time).position, roadAnchor(unit.id, unit.home));
  }
  const paused = reduceShift(patrolling, { type: 'pause' });
  equal(tick(paused, 5), paused);
  const next = tick(reduceShift(paused, { type: 'resume' }));
  notDeepStrictEqual(vehicle(next).position, vehicle(patrolling).position);
  deepStrictEqual(vehicle(tick(started, 36)).position, vehicle(started).position);
});

test('a patrolling unit departs from its current map position and arrives by its ETA', () => {
  const shift = tick(locateFire(reduceShift(createShift(), { type: 'start' })), 6);
  const unit = vehicle(shift);
  const before = roadView(unit, shift.time).position;
  const dispatched = reduceShift(shift, { type: 'dispatch', id: 'F-101', unitId: unit.id });
  const assigned = vehicle(dispatched);
  equal(assigned.status, 'en_route');
  equal(assigned.patrol, undefined);
  ok(assigned.journey);
  deepStrictEqual(roadView(assigned, dispatched.time).position, before);
  const travelling = tick(dispatched, 5);
  notDeepStrictEqual(roadView(vehicle(travelling), travelling.time).position, before);
  const arrived = tick(dispatched, assigned.journey.end - dispatched.time);
  equal(vehicle(arrived).status, 'on_scene');
});

test('recall from either side of the station access point reaches base and resumes patrol', () => {
  const shift = tick(locateFire(reduceShift(createShift(), { type: 'start' })), 9);
  const dispatched = reduceShift(shift, { type: 'dispatch', id: 'F-101', unitId: 'F-06' });
  const journey = vehicle(dispatched).journey;
  ok(journey && journey.stationIndex > 0);
  for (const afterSeconds of [0, 1, 5]) {
    const travelling = tick(dispatched, afterSeconds);
    const recalled = reduceShift(travelling, { type: 'recall', unitId: 'F-06' });
    const returning = vehicle(recalled);
    equal(returning.status, 'returning');
    ok(returning.journey);
    deepStrictEqual(roadView(returning, recalled.time).position, roadView(vehicle(travelling), travelling.time).position);
    deepStrictEqual(returning.journey.route.at(-1), roadAnchor(returning.id, returning.home));

    const returned = tick(recalled, returning.journey.end - recalled.time);
    equal(vehicle(returned).status, 'available');
    notDeepStrictEqual(vehicle(tick(returned)).position, vehicle(returned).position);
  }
});

test('vehicles return to base after resolution and resume patrol', () => {
  let shift = locateFire(reduceShift(createShift(), { type: 'start' }));
  shift = tick(shift, 6);
  for (const unitId of ['F-06', 'M-03']) {
    shift = reduceShift(shift, { type: 'dispatch', id: 'F-101', unitId });
  }

  shift = tick(shift, 50);
  equal(shift.incidents.find(({ id }) => id === 'F-101')?.status, 'resolved');
  const returning = vehicle(shift, 'M-03');
  equal(returning.status, 'returning');
  ok(returning.journey);
  const returned = tick(shift, returning.journey.end - shift.time);
  equal(vehicle(returned, 'M-03').status, 'available');
  notDeepStrictEqual(vehicle(tick(returned), 'M-03').position, vehicle(returned, 'M-03').position);
});
