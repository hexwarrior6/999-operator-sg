import { fleet, scenarios, type ShiftScenario } from '../data/shift-one';
import type { CallStatus, IncidentStatus, Position, Unit, UnitType } from './types';

export const SHIFT_SECONDS = 150;
const VEHICLE_TRAVEL_TIME_MULTIPLIER = 4;
export const unitNames: Record<UnitType, string> = { police: 'Police', fire: 'Fire engine', ambulance: 'Ambulance' };

export type Incident = {
  id: string;
  status: IncidentStatus;
  call: CallStatus;
  answered: boolean;
  located: boolean;
  answers: string[];
  responseAt?: number;
  score: number;
};

type Journey = { from: Position; to: Position; start: number; end: number };
export type FleetUnit = Unit & { base: string; home: Position; journey?: Journey };
export type Shift = {
  phase: 'ready' | 'running' | 'paused' | 'finished';
  time: number;
  incidents: Incident[];
  units: FleetUnit[];
  log: { time: number; text: string }[];
};

type Command =
  | { type: 'start' | 'pause' | 'resume' | 'tick' | 'reset' }
  | { type: 'answer' | 'hold' | 'end'; id: string }
  | { type: 'ask'; id: string; question: string }
  | { type: 'dispatch'; id: string; unitId: string }
  | { type: 'recall'; unitId: string };

export function createShift(): Shift {
  return {
    phase: 'ready', time: 0, incidents: [], log: [],
    units: fleet.map(unit => ({ ...unit, home: unit.position, status: 'available' })),
  };
}

export function scenarioFor(id: string): ShiftScenario {
  const scenario = scenarios.find(item => item.id === id);
  if (!scenario) throw new Error(`Unknown scenario ${id}`);
  return scenario;
}

export function isClosed(incident: Incident) {
  return incident.status === 'resolved' || incident.status === 'failed';
}

export function deadline(incident: Incident) {
  const scenario = scenarioFor(incident.id);
  return scenario.arrival + scenario.deadlineSeconds;
}

function log(state: Shift, message: string) {
  state.log.push({ time: state.time, text: message });
}

function receiveCalls(state: Shift) {
  for (const scenario of scenarios.filter(item => item.arrival === state.time)) {
    state.incidents.push({ id: scenario.id, status: 'reported', call: 'queued', answered: false, located: false, answers: [], score: 0 });
    log(state, `${scenario.id} · Incoming ${scenario.channel} call`);
  }
}

function beginJourney(unit: FleetUnit, to: Position, now: number) {
  const distance = Math.hypot(to.x - unit.position.x, to.y - unit.position.y);
  const duration = Math.max(3, Math.ceil(distance / 21)) * VEHICLE_TRAVEL_TIME_MULTIPLIER;
  unit.journey = { from: unit.position, to, start: now, end: now + duration };
}

function returnToBase(unit: FleetUnit, now: number) {
  beginJourney(unit, unit.home, now);
  unit.status = 'returning';
  delete unit.incidentId;
}

function updateFleet(state: Shift) {
  for (const unit of state.units) {
    const journey = unit.journey;
    if (!journey) continue;
    const progress = Math.min(1, (state.time - journey.start) / (journey.end - journey.start));
    unit.position = {
      x: journey.from.x + (journey.to.x - journey.from.x) * progress,
      y: journey.from.y + (journey.to.y - journey.from.y) * progress,
    };
    if (progress < 1) continue;
    if (unit.status === 'en_route') log(state, `${unit.id} arrived at ${unit.incidentId}`);
    unit.status = unit.status === 'en_route' ? 'on_scene' : 'available';
    delete unit.journey;
  }
}

function closeIncident(state: Shift, incident: Incident, resolved: boolean) {
  const scenario = scenarioFor(incident.id);
  incident.status = resolved ? 'resolved' : 'failed';
  incident.call = 'ended';
  const assigned = state.units.filter(unit => unit.incidentId === incident.id);
  if (resolved) {
    const essential = scenario.facts.filter(fact => fact.essential);
    const known = essential.filter(fact => incident.answers.includes(fact.id)).length;
    const responseTime = (incident.responseAt ?? state.time) - scenario.arrival;
    const unusedUnits = assigned.length - scenario.requiredUnits.length;
    incident.score = Math.max(0, Math.round(50 + 30 * (1 - responseTime / scenario.deadlineSeconds) + 20 * known / essential.length - 5 * unusedUnits));
  }
  log(state, resolved ? `${incident.id} resolved · +${incident.score} pts` : `${incident.id} closed without resolution`);
  for (const unit of assigned) returnToBase(unit, state.time);
}

function updateIncidents(state: Shift) {
  for (const incident of state.incidents) {
    if (isClosed(incident)) continue;
    const assigned = state.units.filter(unit => unit.incidentId === incident.id);
    const required = scenarioFor(incident.id).requiredUnits;
    const covered = required.every(type => assigned.some(unit => unit.type === type && unit.status === 'on_scene'));
    if (covered) {
      incident.responseAt ??= state.time;
      incident.status = 'on_scene';
      if (state.time - incident.responseAt >= scenarioFor(incident.id).resolutionSeconds) {
        closeIncident(state, incident, true);
      }
    } else if (state.time >= deadline(incident)) {
      closeIncident(state, incident, false);
    } else {
      delete incident.responseAt;
      if (!assigned.length) incident.status = incident.located ? 'located' : 'reported';
      else incident.status = assigned.some(unit => unit.status === 'on_scene') ? 'responding' : 'dispatched';
    }
  }
  const allReturned = state.units.every(unit => unit.status === 'available');
  const allClosed = state.incidents.length === scenarios.length && state.incidents.every(isClosed);
  if (state.time >= SHIFT_SECONDS || (allClosed && allReturned)) {
    for (const incident of state.incidents.filter(item => !isClosed(item))) closeIncident(state, incident, false);
    state.phase = 'finished';
    log(state, 'Shift complete');
  }
}

export function reduceShift(previous: Shift, command: Command): Shift {
  if (command.type === 'reset') return createShift();
  if (command.type === 'start' && previous.phase === 'ready') {
    const started: Shift = { ...createShift(), phase: 'running' };
    log(started, 'Dispatch shift opened');
    receiveCalls(started);
    return started;
  }
  if (command.type === 'resume' && previous.phase === 'paused') return { ...previous, phase: 'running' };
  if (previous.phase !== 'running') return previous;
  if (command.type === 'pause') return { ...previous, phase: 'paused' };

  const state: Shift = {
    ...previous,
    incidents: previous.incidents.map(incident => ({ ...incident, answers: [...incident.answers] })),
    units: previous.units.map(unit => ({ ...unit })),
    log: [...previous.log],
  };

  if (command.type === 'tick') {
    state.time += 1;
    receiveCalls(state);
    updateFleet(state);
    updateIncidents(state);
    return state;
  }

  if (command.type === 'recall') {
    const unit = state.units.find(item => item.id === command.unitId);
    if (!unit || unit.status !== 'en_route') return previous;
    log(state, `${unit.id} recalled from ${unit.incidentId}`);
    returnToBase(unit, state.time);
    updateIncidents(state);
    return state;
  }

  if (!('id' in command)) return previous;
  const incident = state.incidents.find(item => item.id === command.id);
  if (!incident || isClosed(incident)) return previous;
  const scenario = scenarioFor(incident.id);

  switch (command.type) {
    case 'answer':
      if (incident.call !== 'queued' && incident.call !== 'held') return previous;
      for (const item of state.incidents) if (item.call === 'active') item.call = 'held';
      incident.call = 'active';
      incident.answered = true;
      log(state, `${incident.id} · Call answered`);
      break;
    case 'hold':
    case 'end':
      if (incident.call !== 'active' && !(command.type === 'end' && incident.call === 'held')) return previous;
      incident.call = command.type === 'hold' ? 'held' : 'ended';
      log(state, `${incident.id} · Call ${incident.call}`);
      break;
    case 'ask': {
      const question = scenario.questions.find(item => item.id === command.question);
      if (incident.call !== 'active' || !question || incident.answers.includes(question.id)) return previous;
      incident.answers.push(question.id);
      if (question.confirmsLocation) {
        incident.located = true;
        incident.status = 'located';
        log(state, `${incident.id} · Location confirmed`);
      }
      break;
    }
    case 'dispatch': {
      const unit = state.units.find(item => item.id === command.unitId);
      if (!incident.located || unit?.status !== 'available') return previous;
      beginJourney(unit, scenario.location.position, state.time);
      unit.status = 'en_route';
      unit.incidentId = incident.id;
      log(state, `${unit.id} dispatched to ${incident.id}`);
      updateIncidents(state);
      break;
    }
  }
  return state;
}
