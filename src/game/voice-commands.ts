import { isClosed, scenarioFor, type Shift } from './shift';
import type { UnitType } from './types';

type VoiceCommand =
  | { type: 'answer' | 'hold' | 'end'; id: string }
  | { type: 'dispatch'; id: string; unitId: string };

type Outcome = { command: VoiceCommand } | { error: string };

const unitWords: [RegExp, UnitType][] = [
  [/\b(?:fire engine|fire truck|fire appliance)\b|消防车/, 'fire'],
  [/\bambulance\b|救护车/, 'ambulance'],
  [/\b(?:police car|patrol car|police unit)\b|警车/, 'police'],
];

export function voiceCommand(shift: Shift, spoken: string, selectedCase?: string): Outcome | undefined {
  const text = spoken.trim().replace(/[.!?。！？]+$/, '');
  const answer = /^(?:please[ ,]+)?(?:answer|pick up|resume) (?:the |this |next )?(?:(?:incoming )?call\b|phone\b|[FMP]\s*[-–]?\s*\d{3}\b)|^(?:请)?接(?:听)?(?:下一通|这通)?电话/i.test(text);
  const hold = /^(?:please[ ,]+)?(?:hold (?:the |this )?call|put (?:the |this )?call on hold)\b|^(?:请)?(?:暂挂|保持通话)/i.test(text);
  const end = /^(?:please[ ,]+)?(?:end (?:the |this )?call|hang up)\b|^(?:请)?挂断/i.test(text);
  const dispatch = /^(?:please[ ,]+)?(?:dispatch\b|send\b(?!\s+me\b))|^(?:请)?(?:派遣|调度|派)/i.test(text);
  if (!answer && !hold && !end && !dispatch) return;
  if (/\b(?:do not|don['’]t|instead of|not)\b|不要|别派/i.test(text)) return;
  if (shift.phase !== 'running') return { error: 'Resume the shift before using a voice command.' };

  const explicitCase = text.match(/\b([FMP])\s*[-–]?\s*(\d{3})\b/i);
  const caseId = explicitCase && `${explicitCase[1].toUpperCase()}-${explicitCase[2]}`;
  const open = shift.incidents.filter(item => !isClosed(item));
  const line = open.find(item => item.call === 'active');
  const named = caseId ? open.find(item => item.id === caseId) : undefined;
  if (caseId && !named) return { error: `No open incident ${caseId}.` };
  const selected = open.find(item => item.id === selectedCase);

  if (answer) {
    const waiting = open.filter(item => item.call === 'queued' || item.call === 'held');
    const incident = named ?? (/\bnext\b|下一通/i.test(text) ? waiting[0] : waiting.find(item => item.id === selected?.id) ?? waiting[0]);
    if (!incident || !waiting.includes(incident)) return { error: 'There is no waiting call to answer.' };
    return { command: { type: 'answer', id: incident.id } };
  }

  if (hold || end) {
    const incident = named ?? line;
    if (!incident || (incident.call !== 'active' && !(end && incident.call === 'held'))) return { error: 'There is no matching call on the line.' };
    return { command: { type: hold ? 'hold' : 'end', id: incident.id } };
  }

  const incident = named ?? selected ?? line;
  if (!incident?.located) return { error: 'Confirm the caller’s location before dispatching.' };
  if (!named && /\bto\b/i.test(text) && !/\bto (?:the |this |selected )?(?:scene|incident|call)$/i.test(text)) {
    return { error: 'Specify the incident ID or say “to the scene”.' };
  }
  const unitMatches = [...text.matchAll(/\b([PFM])\s*[-–]?\s*(\d{1,2})\b/gi)];
  const unitMatch = unitMatches[0];
  const unitId = unitMatch && `${unitMatch[1].toUpperCase()}-${unitMatch[2].padStart(2, '0')}`;
  const matches = unitWords.filter(([word]) => word.test(text));
  const type = matches[0]?.[1];
  if (unitMatches.length > 1 || matches.length > 1 || (!unitId && (
    matches.length !== 1 || /\b(?:two|three|all|both|\d+)\s+(?:fire|ambulance|patrol|police)/i.test(text)
  ))) {
    return { error: 'Say one unit ID or one vehicle type per dispatch.' };
  }
  const destination = scenarioFor(incident.id).location.position;
  const distance = ({ position }: Shift['units'][number]) => Math.hypot(position.x - destination.x, position.y - destination.y);
  const unit = unitId
    ? shift.units.find(item => item.id === unitId && item.status === 'available')
    : shift.units.filter(item => item.status === 'available' && item.type === type).sort((a, b) => distance(a) - distance(b))[0];
  return unit
    ? { command: { type: 'dispatch', id: incident.id, unitId: unit.id } }
    : { error: unitId ? `Unit ${unitId} is unavailable.` : 'No matching unit is available.' };
}
