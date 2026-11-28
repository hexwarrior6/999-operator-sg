import { isClosed, scenarioFor, unitNames, type Shift } from './shift';
import type { UnitType } from './types';

type RadioOrder =
  | { action: 'dispatch'; incidentId: string; unitId?: string; service?: UnitType; access?: string }
  | { action: 'status' | 'access'; unitId: string; access?: string }
  | { action: 'answer' | 'hold' | 'end'; incidentId?: string };

export function parseRadioOrder(payload: unknown): RadioOrder | undefined {
  if (typeof payload !== 'string' || payload.length > 800) return;
  let parsed;
  try { parsed = JSON.parse(payload); } catch { return; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
  const { action, incidentId, unitId, service, access } = parsed;
  if ((incidentId != null && (typeof incidentId !== 'string' || !/^[A-Z]-\d{3}$/.test(incidentId)))
    || (unitId != null && (typeof unitId !== 'string' || !/^[A-Z]-\d{2}$/.test(unitId)))
    || (access != null && (typeof access !== 'string' || access.length > 140))) return;
  if (action === 'dispatch' && incidentId && Boolean(unitId) !== Boolean(service)) {
    if (service && service !== 'fire' && service !== 'ambulance' && service !== 'police') return;
    return { action, incidentId, unitId, service, access };
  }
  if ((action === 'status' || action === 'access') && unitId) return { action, unitId, access };
  if (action === 'answer' || action === 'hold' || action === 'end') return { action, incidentId };
}

type EngineCommand =
  | { type: 'dispatch'; id: string; unitId: string }
  | { type: 'answer' | 'hold' | 'end'; id: string };

type RadioResult = { ok: false; message: string }
  | { ok: true; message: string; command?: EngineCommand };

function ask(message: string): RadioResult { return { ok: false, message }; }

export function validateRadioOrder(shift: Shift, order: RadioOrder): RadioResult {
  if (shift.phase !== 'running') return ask('Dispatch, the shift is paused. Resume and call again.');
  const open = shift.incidents.filter(incident => !isClosed(incident));

  if (order.action === 'dispatch') {
    const incident = open.find(item => item.id === order.incidentId && item.located);
    if (!incident) return ask('Dispatch, repeat the destination. I need a confirmed map point or a named incident.');
    const scenario = scenarioFor(incident.id);
    const destination = scenario.location.position;
    const distance = ({ position }: Shift['units'][number]) => Math.hypot(position.x - destination.x, position.y - destination.y);
    const unit = order.unitId
      ? shift.units.find(item => item.id === order.unitId && item.status === 'available')
      : shift.units.filter(item => item.type === order.service && item.status === 'available').sort((a, b) => distance(a) - distance(b))[0];
    if (!unit) return ask(order.unitId ? `${order.unitId} isn’t available. Which unit should take it?` : 'No matching crew is available. Which other unit should take it?');
    const accessConfirmed = order.access?.toLowerCase().trim() === scenario.radioLocation.toLowerCase();
    return {
      ok: true,
      command: { type: 'dispatch', id: incident.id, unitId: unit.id },
      message: accessConfirmed
        ? `${unit.id} is en route to Point ${scenario.point} via ${scenario.radioLocation}.`
        : `${unit.id} is en route to Point ${scenario.point}. Ask which entrance or meeting point the crew should use.`,
    };
  }

  if (order.action === 'status' || order.action === 'access') {
    const unit = shift.units.find(item => item.id === order.unitId && (item.status === 'en_route' || item.status === 'on_scene'));
    const incident = open.find(item => item.id === unit?.incidentId);
    if (!unit || !incident) return ask('Which crew is this for? I don’t have that unit assigned to an open incident.');
    const scenario = scenarioFor(incident.id);
    if (order.action === 'access') {
      if (order.access?.toLowerCase().trim() !== scenario.radioLocation.toLowerCase()) {
        return ask('Dispatch, repeat the confirmed entrance or meeting point.');
      }
      return { ok: true, message: `${unit.id} copies access at ${scenario.radioLocation}.` };
    }
    const remaining = Math.max(1, (unit.journey?.end ?? shift.time) - shift.time);
    return {
      ok: true,
      message: unit.status === 'on_scene' ? `${unit.id} is on scene and checking the situation.`
        : `${unit.id} is en route to Point ${scenario.point}, about ${remaining} seconds out.`,
    };
  }

  if (order.action === 'answer' || order.action === 'hold' || order.action === 'end') {
    const incident = open.find(item => (!order.incidentId || item.id === order.incidentId) && (
      order.action === 'answer' ? item.call === 'queued' || item.call === 'held'
        : item.call === 'active' || (order.action === 'end' && item.call === 'held')
    ));
    if (!incident) return ask('No matching phone call. Repeat the incident ID or try the call queue.');
    return {
      ok: true,
      command: { type: order.action, id: incident.id },
      message: `Phone console accepted ${order.action} for ${incident.id}.`,
    };
  }
  return ask('Say again. What should the crew do?');
}

export function radioContext(shift: Shift, incidentId?: string, unitId?: string) {
  return {
    selectedIncident: incidentId,
    selectedUnit: unitId,
    units: shift.units.map(unit => ({ id: unit.id, type: unit.type, name: unitNames[unit.type], status: unit.status, incident: unit.incidentId })),
    incidents: shift.incidents.filter(incident => !isClosed(incident)).map(incident => {
      const scenario = scenarioFor(incident.id);
      return {
        id: incident.id,
        call: incident.call,
        confirmed: incident.located,
        ...(incident.located ? { point: scenario.point, place: scenario.location.label, access: scenario.radioLocation }
          : incident.answers.includes('area') ? { area: scenario.searchArea.label } : {}),
      };
    }),
  };
}

export type RadioContext = ReturnType<typeof radioContext>;
export type { RadioOrder, RadioResult };
