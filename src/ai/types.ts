import type { Scenario } from '../game/types';
export type DialogueTurn = { role: 'player' | 'caller'; text: string };
export interface CallerAdapter {
  respond(input: { scenario: Scenario; history: DialogueTurn[]; message: string }): Promise<{ text: string; candidateFactIds: string[] }>;
}
