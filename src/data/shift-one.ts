import { positionAt } from '../game/geography';
import type { Scenario, UnitType, Position } from '../game/types';

export type Question = {
  id: string; prompt: string; reply: string;
  requires?: string; confirmsLocation?: boolean; response?: UnitType;
  locationPhrases?: string[];
};
export type ShiftScenario = Scenario & {
  title: string;
  arrival: number;
  point: string;
  radioLocation: string;
  searchArea: { label: string; position: Position };
  questions: Question[];
  delivery: { voiceId: string; openingCue: string; direction: string; cues: string };
};

export const scenarios: ShiftScenario[] = [
  {
    id: 'F-101', title: 'Smoke at a housing block', arrival: 0, point: 'A', category: 'fire', channel: 995,
    radioLocation: 'Maple Court east lobby',
    location: { label: 'Toa Payoh · Maple Court', position: positionAt(103.8505, 1.3349) },
    searchArea: { label: 'Around Toa Payoh', position: positionAt(103.8472, 1.3395) },
    caller: { name: 'Nur Aina', personality: 'Frightened neighbour trying to think clearly', opening: 'Hello? There’s smoke in the corridor. I’m downstairs, I— I don’t know what to do.' },
    delivery: {
      voiceId: 'cgSgspJ2msm6clMCkdW9', openingCue: 'out of breath',
      direction: 'Start pitched up, breath coming in short bursts. Let a frightening detail spill out quickly. Pause and almost restart when looking for a sign. Give its exact words more slowly, then tense up again if asked about the neighbour’s breathing. Once a crew is actually on the way, let out a breath and settle slightly.',
      cues: 'Use [anxious] on an urgent detail, [slow] just before a sign, or [sighs] when help is actually on the way.',
    },
    facts: [
      { id: 'area', text: 'Somewhere near a sheltered drop-off in Toa Payoh.', essential: false },
      { id: 'landmark', text: 'The sign reads Maple Court.', essential: false },
      { id: 'location', text: 'Maple Court in Toa Payoh, east lobby.', essential: true },
      { id: 'smoke', text: 'Smoke is coming from one flat into the corridor.', essential: true },
      { id: 'breathing', text: 'A neighbour is coughing and having trouble breathing.', essential: true },
    ],
    questions: [
      { id: 'area', prompt: 'Where are you right now?', reply: 'I’m downstairs by a covered drop-off. Somewhere in Toa Payoh. I don’t know the block number.', locationPhrases: ['Toa Payoh'] },
      { id: 'landmark', requires: 'area', prompt: 'Can you read a sign or building name?', reply: 'Hang on. The sign just above me says Maple Court.', locationPhrases: ['Maple Court'] },
      { id: 'location', requires: 'landmark', prompt: 'Which entrance should the crews use?', reply: 'The east lobby. I’m under the sign marked East Lobby, by the drop-off.', confirmsLocation: true, locationPhrases: ['east lobby', 'eastern lobby'] },
      { id: 'smoke', response: 'fire', prompt: 'What can you see?', reply: 'Smoke is coming from one flat and spreading into the corridor.' },
      { id: 'breathing', response: 'ambulance', prompt: 'Is anyone hurt?', reply: 'My neighbour came down coughing. She’s struggling to breathe.' },
    ],
    requiredUnits: ['fire', 'ambulance'], deadlineSeconds: 66, resolutionSeconds: 9,
  },
  {
    id: 'M-102', title: 'Passenger collapsed', arrival: 28, point: 'B', category: 'medical', channel: 995,
    radioLocation: 'East Junction concourse, by the fare gates',
    location: { label: 'Tampines · East Junction concourse', position: positionAt(103.9452, 1.3531) },
    searchArea: { label: 'Around Tampines', position: positionAt(103.9394, 1.3589) },
    caller: { name: 'Dev Shah', personality: 'Commuter trying to stay composed while helping a stranger', opening: 'There’s someone on the floor by the station exit. Hang on… I’ve only just got here.' },
    delivery: {
      voiceId: 'cjVigY5qzO86Huf0OWal', openingCue: 'quietly concerned',
      direction: 'Keep your voice low and close to the phone, trying not to alarm the passenger. Pause briefly while checking what you can see. Let the pace and pitch lift when discussing their condition, then steady yourself when giving directions.',
      cues: 'Use [quietly] when speaking beside the passenger or [slow] when reading signs. Avoid frantic breathing or panic.',
    },
    facts: [
      { id: 'area', text: 'Near a station exit in Tampines.', essential: false },
      { id: 'landmark', text: 'The station sign says East Junction.', essential: false },
      { id: 'location', text: 'East Junction concourse in Tampines, beside the fare gates.', essential: true },
      { id: 'condition', text: 'Passenger is awake but too weak to stand.', essential: true },
      { id: 'onset', text: 'Caller arrived after the fall and does not know what caused it.', essential: false },
      { id: 'access', text: 'Caller will ask a station attendant to meet the crew at the east entrance.', essential: false },
    ],
    questions: [
      { id: 'area', prompt: 'What area are you in?', reply: 'Tampines. We’re somewhere by the station exit. I’ve only just come over to help.', locationPhrases: ['Tampines'] },
      { id: 'landmark', requires: 'area', prompt: 'Can you read the station name on the sign?', reply: 'One second. It says East Junction.', locationPhrases: ['East Junction'] },
      { id: 'location', requires: 'landmark', prompt: 'Where inside East Junction are you?', reply: 'On the concourse, beside the fare gates. I’m standing with the passenger.', confirmsLocation: true, locationPhrases: ['fare gate', 'fare gates', 'ticket gate', 'ticket gates', 'ticket barriers'] },
      { id: 'condition', response: 'ambulance', prompt: 'How is the passenger now?', reply: 'They’re awake and answering me, but they can’t stand up.' },
      { id: 'onset', prompt: 'Did you see what happened before they fell?', reply: 'No. I only saw them on the floor when I got here.' },
      { id: 'access', requires: 'location', prompt: 'Who can meet the crew?', reply: 'I’ll ask another attendant to meet them at the east entrance.' },
    ],
    requiredUnits: ['ambulance'], deadlineSeconds: 56, resolutionSeconds: 7,
  },
  {
    id: 'P-103', title: 'Disturbance at a hawker centre', arrival: 57, point: 'C', category: 'public_safety', channel: 999,
    radioLocation: 'Lantern Market west entrance',
    location: { label: 'Jurong East · Lantern Market', position: positionAt(103.7428, 1.3331) },
    searchArea: { label: 'Around Jurong East', position: positionAt(103.7480, 1.3384) },
    caller: { name: 'Mei Tan', personality: 'Market supervisor exaggerating a disturbance to get a faster police response', opening: 'There’s practically a riot in my food hall. You are going to send someone, right?' },
    delivery: {
      voiceId: 'Xb7hH8MSUJpSbSDYk0k2', openingCue: 'dry and impatient',
      direction: 'Sound superior and irritated, with dry emphasis on “practically” and “right.” Start as though your time is more important. If pressed for specifics, hesitate, then admit in a flatter, less certain voice that it is two people arguing. Your opening exaggerates the incident. Never invent violence, weapons or injuries.',
      cues: 'Use [sarcastic] when dismissing a question, [sighs] if made to repeat an address, or speak plainly when correcting the exaggeration.',
    },
    facts: [
      { id: 'area', text: 'A food hall near the shops in Jurong East.', essential: false },
      { id: 'landmark', text: 'The market sign says Lantern Market.', essential: false },
      { id: 'location', text: 'Lantern Market in Jurong East, west entrance.', essential: true },
      { id: 'situation', text: 'Two people are arguing and blocking the central aisle.', essential: true },
      { id: 'injuries', text: 'The caller has seen no injuries.', essential: false },
    ],
    questions: [
      { id: 'area', prompt: 'Where is the food hall?', reply: 'In Jurong East, beside the row of shops. I couldn’t tell you the street number.', locationPhrases: ['Jurong East'] },
      { id: 'landmark', requires: 'area', prompt: 'Can you see the name of the market?', reply: 'The big sign above the door says Lantern Market.', locationPhrases: ['Lantern Market'] },
      { id: 'location', requires: 'landmark', prompt: 'Which door should the patrol meet you at?', reply: 'The west entrance, facing the shops. I’ll be by the door.', confirmsLocation: true, locationPhrases: ['west entrance', 'west door', 'western entrance'] },
      { id: 'situation', response: 'police', prompt: 'What is happening now?', reply: 'Two people are yelling in the central aisle. Stallholders can’t get past them.' },
      { id: 'injuries', prompt: 'Has anyone been injured?', reply: 'I haven’t seen anyone get hurt.' },
    ],
    requiredUnits: ['police'], deadlineSeconds: 58, resolutionSeconds: 8,
  },
];

type FleetBase = { id: string; type: UnitType; base: string; position: Position };
export const fleet: FleetBase[] = [
  { id: 'P-12', type: 'police', base: 'West patrol post', position: positionAt(103.7204, 1.3567) },
  { id: 'P-24', type: 'police', base: 'Harbour patrol post', position: positionAt(103.8470, 1.2878) },
  { id: 'F-06', type: 'fire', base: 'Central fire station', position: positionAt(103.8115, 1.3223) },
  { id: 'M-03', type: 'ambulance', base: 'North medical post', position: positionAt(103.8072, 1.3829) },
  { id: 'M-08', type: 'ambulance', base: 'East medical post', position: positionAt(103.9183, 1.3329) },
];
