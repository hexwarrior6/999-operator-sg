import { heardLocation } from './intake';
import { isClosed, scenarioFor, type FleetUnit, type Shift } from './shift';
import { radioCallsigns } from './voice-commands';

export type CrewTransmission = { operator?: string; reply: string; needsAccess: boolean };

const accessQuestion = {
  fire: 'Which entrance can the engine reach?',
  ambulance: 'Where should the medics meet the patient?',
  police: 'Which entrance should we use?',
};

export function dispatchReadback(unit: FleetUnit, id: string, order: string): CrewTransmission {
  const scenario = scenarioFor(id);
  const hasAccess = heardLocation(scenario, order).includes('location');
  return {
    operator: order,
    reply: hasAccess ? `Copy. We’ll meet you at ${scenario.radioLocation}.`
      : `Copy, Point ${scenario.point}. ${accessQuestion[unit.type]}`,
    needsAccess: !hasAccess,
  };
}

export function crewFollowup(shift: Shift, text: string, selectedUnit?: string, needsAccess = false) {
  const addressed = radioCallsigns(text);
  if (addressed.length > 1) return;
  const unit = shift.units.find(item => item.id === (addressed[0] ?? selectedUnit));
  const incident = shift.incidents.find(item => item.id === unit?.incidentId && !isClosed(item));
  if (!unit || !incident || (unit.status !== 'en_route' && unit.status !== 'on_scene')) return;
  const scenario = scenarioFor(incident.id);
  const status = /\b(?:eta|status|update|how far|how long|where are you|where are they|are you close|are you there|are you (?:on scene|at|responding|en route|heading)|arrived yet|how (?:are things|is it looking))\b/i.test(text);
  const scene = /\b(?:what (?:can|do) you see|what(?:['’]s| is) (?:happening|the situation)|need any (?:help|backup|support)|what do you need)\b/i.test(text);
  const hasAccess = heardLocation(scenario, text).includes('location');
  const givingAccess = /\b(?:entrance|lobby|gate|concourse|door|drop[- ]?off)\b/i.test(text);
  if (!status && !scene && !hasAccess && (!needsAccess || !givingAccess)) return;

  let reply: string;
  if (status || scene) {
    const remaining = Math.max(0, (unit.journey?.end ?? shift.time) - shift.time);
    reply = unit.status === 'on_scene'
      ? 'We’re on scene and checking the situation.'
      : `Still on the way to Point ${scenario.point}. About ${Math.max(1, remaining)} seconds out.`;
  } else if (hasAccess) {
    reply = `Copy, ${scenario.radioLocation}.`;
  } else {
    reply = `I couldn’t confirm that access point. ${accessQuestion[unit.type]}`;
  }
  return { unit, transmission: { operator: text, reply, needsAccess: needsAccess && !hasAccess } satisfies CrewTransmission };
}
