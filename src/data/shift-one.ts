import { positionAt } from '../game/geography';
import type { Scenario, UnitType, Position } from '../game/types';

type Question = { id: string; prompt: string; reply: string; confirmsLocation?: boolean };
export type ShiftScenario = Scenario & {
  title: string;
  arrival: number;
  questions: Question[];
  delivery: { voiceId: string; direction: string };
};

export const scenarios: ShiftScenario[] = [
  {
    id: 'F-101', title: 'Smoke at a housing block', arrival: 0, category: 'fire', channel: 995,
    location: { label: 'Toa Payoh · Maple Court', position: positionAt(103.8505, 1.3349) },
    caller: { name: 'Nur Aina', personality: 'Worried neighbour', opening: 'There’s smoke coming out into the corridor. I’m on the phone from downstairs.' },
    delivery: { voiceId: 'cgSgspJ2msm6clMCkdW9', direction: 'Sound frightened and slightly out of breath. Use clipped phrases at first. Slow down and say the address clearly when asked.' },
    facts: [
      { id: 'location', text: 'Maple Court in Toa Payoh, east lobby.', essential: true },
      { id: 'smoke', text: 'Smoke is coming from one flat into the corridor.', essential: true },
      { id: 'breathing', text: 'A neighbour is coughing and having trouble breathing.', essential: true },
    ],
    questions: [
      { id: 'location', prompt: 'Where are you?', reply: 'Maple Court, Toa Payoh. I’m by the east lobby.', confirmsLocation: true },
      { id: 'smoke', prompt: 'What can you see?', reply: 'Smoke is coming from one flat and spreading into the corridor.' },
      { id: 'breathing', prompt: 'Is anyone hurt?', reply: 'My neighbour came down coughing. She’s struggling to breathe.' },
    ],
    requiredUnits: ['fire', 'ambulance'], deadlineSeconds: 66, resolutionSeconds: 9,
  },
  {
    id: 'M-102', title: 'Passenger collapsed', arrival: 28, category: 'medical', channel: 995,
    location: { label: 'Tampines · East Junction concourse', position: positionAt(103.9452, 1.3531) },
    caller: { name: 'Dev Shah', personality: 'Station attendant', opening: 'A passenger just fell near the exit. I’m with them now.' },
    delivery: { voiceId: 'cjVigY5qzO86Huf0OWal', direction: 'Sound focused and controlled. Give observations in short, precise phrases, with quiet urgency when describing the passenger.' },
    facts: [
      { id: 'location', text: 'East Junction concourse in Tampines, beside the fare gates.', essential: true },
      { id: 'condition', text: 'Passenger is awake but too weak to stand.', essential: true },
      { id: 'access', text: 'Station attendant will meet the crew at the east entrance.', essential: false },
    ],
    questions: [
      { id: 'location', prompt: 'Which station and entrance?', reply: 'East Junction in Tampines, at the fare gates on the concourse.', confirmsLocation: true },
      { id: 'condition', prompt: 'How is the passenger now?', reply: 'They’re awake and answering me, but they can’t stand up.' },
      { id: 'access', prompt: 'Who can meet the crew?', reply: 'I’ll ask another attendant to meet them at the east entrance.' },
    ],
    requiredUnits: ['ambulance'], deadlineSeconds: 56, resolutionSeconds: 7,
  },
  {
    id: 'P-103', title: 'Disturbance at a hawker centre', arrival: 57, category: 'public_safety', channel: 999,
    location: { label: 'Jurong East · Lantern Market', position: positionAt(103.7428, 1.3331) },
    caller: { name: 'Mei Tan', personality: 'Market supervisor', opening: 'An argument has stopped service in part of the food hall. The crowd is getting bigger.' },
    delivery: { voiceId: 'Xb7hH8MSUJpSbSDYk0k2', direction: 'Sound firm and a little frustrated, as if trying to keep the crowd under control. Stress the entrance and say clearly when an injury is unconfirmed.' },
    facts: [
      { id: 'location', text: 'Lantern Market in Jurong East, west entrance.', essential: true },
      { id: 'situation', text: 'Two people are arguing and blocking the central aisle.', essential: true },
      { id: 'injuries', text: 'The caller has seen no injuries.', essential: false },
    ],
    questions: [
      { id: 'location', prompt: 'Where should the unit meet you?', reply: 'Lantern Market in Jurong East. I’m waiting at the west entrance.', confirmsLocation: true },
      { id: 'situation', prompt: 'What is happening now?', reply: 'Two people are yelling in the central aisle. Stallholders can’t get past them.' },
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
