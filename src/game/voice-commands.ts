import { isClosed, scenarioFor, unitNames, type Shift } from './shift';
import type { UnitType } from './types';

type VoiceCommand =
  | { type: 'answer' | 'hold' | 'end'; id: string }
  | { type: 'dispatch'; id: string; unitId: string };

type Outcome = { command: VoiceCommand } | { error: string };

const pointNames: Record<string, string> = {
  a: 'A', alpha: 'A', b: 'B', bravo: 'B', c: 'C', charlie: 'C', d: 'D', delta: 'D',
};

const unitWords: [RegExp, UnitType][] = [
  [/\b(?:fire engine|fire truck|fire appliance|fire crew|firefighters?)\b|消防车/, 'fire'],
  [/\b(?:ambulances?|medical crew|paramedic crew|paramedics?)\b|救护车/, 'ambulance'],
  [/\b(?:police(?: car| unit| officers?)?|patrol(?: car| team| unit)?)\b|警车/, 'police'],
];

const crewNames: Record<UnitType, string> = {
  fire: 'your fire crew', ambulance: 'your medical crew', police: 'your patrol team',
};

const spokenDigits: Record<string, string> = {
  zero: '0', oh: '0', one: '1', two: '2', three: '3', four: '4',
  five: '5', six: '6', seven: '7', eight: '8', nine: '9',
};

const spokenDigit = Object.keys(spokenDigits).join('|');
const spokenCallsign = new RegExp(`\\b([FMP]|eff|em|pee)[ -]+(${spokenDigit}|\\d)[ -]+(${spokenDigit}|\\d)\\b`, 'gi');
const letterNames: Record<string, string> = { eff: 'F', em: 'M', pee: 'P' };

export function normalizeCallsigns(text: string) {
  return text.replace(spokenCallsign, (_match, letter: string, first: string, second: string) =>
    `${letterNames[letter.toLowerCase()] ?? letter.toUpperCase()}-${spokenDigits[first.toLowerCase()] ?? first}${spokenDigits[second.toLowerCase()] ?? second}`);
}

export function radioCallsigns(text: string) {
  return [...new Set([...normalizeCallsigns(text).matchAll(/\b([PFM])\s*[-–—]?\s*(\d{1,2})\b/gi)]
    .map(([, letter, number]) => `${letter.toUpperCase()}-${number.padStart(2, '0')}`))];
}

export function radioOrder(unit: Shift['units'][number], id: string) {
  const { point, radioLocation } = scenarioFor(id);
  return `${unit.id}, respond to Point ${point}, ${radioLocation}. Bring ${crewNames[unit.type]}.`;
}

export function voiceCommand(shift: Shift, spoken: string, selectedCase?: string): Outcome | undefined {
  const text = normalizeCallsigns(spoken.trim().replace(/[.!?。！？]+$/, ''));
  const answer = /^(?:please[ ,]+)?(?:answer|pick up|resume) (?:the |this |next )?(?:(?:incoming )?call\b|phone\b|[FMP]\s*[-–]?\s*\d{3}\b)|^(?:请)?接(?:听)?(?:下一通|这通)?电话/i.test(text);
  const hold = /^(?:please[ ,]+)?(?:hold (?:the |this )?call|put (?:the |this )?call on hold)\b|^(?:请)?(?:暂挂|保持通话)/i.test(text);
  const end = /^(?:please[ ,]+)?(?:end (?:the |this )?call|hang up)\b|^(?:请)?挂断/i.test(text);
  const radio = text.replace(/^(?:control|dispatch control|(?:central )?fire station|(?:north |east )?medical post|(?:west |harbour )?patrol post)(?:[,:]\s*|\s+)/i, '');
  const points = [...new Set([...radio.matchAll(/\b(?:(?:point|location|site|marker)\s+|(?:to|towards?)\s+(?=(?:alpha|bravo|charlie|delta)\b|[a-d](?:$|[,.;])))(alpha|bravo|charlie|delta|[a-d])\b/gi)]
    .map(([, point]) => pointNames[point.toLowerCase()]))];
  const destinationText = radio.match(/\b(?:to|towards?)\s+(.+)|\b(?:at|for)\s+(.+)/i)?.slice(1).find(Boolean)?.toLowerCase();
  const open = shift.incidents.filter(item => !isClosed(item));
  const placeCases = destinationText ? open.filter(item => {
    const [, venue] = scenarioFor(item.id).location.label.toLowerCase().split(' · ');
    return venue && [venue, venue.replace(/ concourse$/, '')].some(name => destinationText.includes(name));
  }) : [];
  const place = placeCases[0];
  const units = radioCallsigns(radio);
  const matches = unitWords.filter(([word]) => word.test(radio));
  const mentionsUnit = units.length > 0 || matches.length > 0;
  const reporting = /\b(?:already|yesterday|earlier|has been|have been|used to)\b|^(?:is|are|was|were|did|has|have|where|when|how)\b/i.test(radio);
  const directOrder = /^(?:(?:please|can you|could you|would you)[ ,]+)?(?:dispatch\b|send\b(?!\s+me\b))|^(?:请)?(?:派遣|调度|派)/i.test(radio);
  const movement = /\b(?:(?:go(?:es)?|head(?:s)?(?: over| out)?|responds?|proceeds?|rolls?|moves?|drive(?:s)?|make your way|get|on (?:your|the) way)\s+(?:to|towards?|for)|(?:we need|can (?:i|we) get|i need|i want|take)\b)/i.test(radio);
  const terseAddress = /^(?:(?:unit\s+)?[FMP]\s*[-–—]?\s*\d{1,2}|(?:an? |the )?(?:ambulance|patrol|fire engine|fire crew))(?:\s*[, :]\s*)(?:to|towards?)\b/i.test(radio);
  const dispatch = !reporting && (directOrder || (mentionsUnit && (destinationText || points.length > 0) && (movement || terseAddress)));
  if (!answer && !hold && !end && !dispatch) return;
  if (/\b(?:do not|don['’]t|instead of|not|stand down|cancel|negative)\b|不要|别派/i.test(text)) return;
  if (shift.phase !== 'running') return { error: 'Resume the shift before using a voice command.' };

  const explicitCase = text.match(/\b([FMP])\s*[-–]?\s*(\d{3})\b/i);
  const caseId = explicitCase && `${explicitCase[1].toUpperCase()}-${explicitCase[2]}`;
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

  const pointAlternatives = /\b(?:point|site|location|marker)\s+(?:alpha|bravo|charlie|delta|[a-d])\s+(?:or|and)\s+(?:alpha|bravo|charlie|delta|[a-d])(?:\s*$|[,.!?])/i;
  if (points.length > 1 || placeCases.length > 1 || pointAlternatives.test(radio)) {
    return { error: 'Give one destination per dispatch.' };
  }
  const point = points[0];
  const pointCase = point && open.find(item => scenarioFor(item.id).point === point);
  if (point && !pointCase) return { error: `No open incident at Point ${point}.` };
  if (named && pointCase && named.id !== pointCase.id) return { error: 'The incident ID and map point do not match.' };
  if (place && ((named && named.id !== place.id) || (pointCase && pointCase.id !== place.id))) {
    return { error: 'The named location does not match that incident.' };
  }
  const incident = named ?? (pointCase || undefined) ?? place ?? selected ?? line;
  if (!incident?.located) return { error: 'Confirm the caller’s location before dispatching.' };
  if (!named && !pointCase && !place && destinationText && !/^(?:the |this |selected )?(?:scene|incident|call)(?:$|[,.])/i.test(destinationText)) {
    return { error: 'Give a map point, incident ID, or say “to the scene”.' };
  }
  const unitId = units[0];
  const type = matches[0]?.[1];
  if (units.length > 1 || matches.length > 1 || (!unitId && (
    matches.length !== 1 || /\b(?:two|three|all|both|\d+)\s+(?:fire|ambulance|patrol|police)/i.test(text)
  ))) {
    return { error: 'Say one unit ID or one vehicle type per dispatch.' };
  }
  const destination = scenarioFor(incident.id).location.position;
  const distance = ({ position }: Shift['units'][number]) => Math.hypot(position.x - destination.x, position.y - destination.y);
  const unit = unitId
    ? shift.units.find(item => item.id === unitId && item.status === 'available')
    : shift.units.filter(item => item.status === 'available' && item.type === type).sort((a, b) => distance(a) - distance(b))[0];
  if (unit && type && unit.type !== type) return { error: `Unit ${unit.id} is a ${unitNames[unit.type].toLowerCase()}. Give one matching crew per order.` };
  return unit
    ? { command: { type: 'dispatch', id: incident.id, unitId: unit.id } }
    : { error: unitId ? `Unit ${unitId} is unavailable.` : 'No matching unit is available.' };
}
