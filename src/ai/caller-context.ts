import type { ShiftScenario } from '../data/shift-one';

export const RECORD_FACT_TOOL = 'record_fact';

export function callerContext(scenario: ShiftScenario, resuming: boolean) {
  const { caller, questions } = scenario;
  return {
    firstMessage: resuming ? 'Hello? Can you still hear me?' : caller.opening,
    voiceId: scenario.delivery.voiceId,
    prompt: [
      'Play a fictional caller on a Singapore emergency dispatch training line.',
      `Your name is ${caller.name}. Your role and demeanor: ${caller.personality}.`,
      `Performance direction: ${scenario.delivery.direction} Convey it through wording and pacing. Do not speak the direction or add bracketed cues.`,
      'Reply immediately in one or two short, natural sentences, like a person on the phone. Answer the question directly without repeating it or adding generic acknowledgements. Speak only from your own knowledge below. If you do not know, say so. Never make up additional facts or act as the dispatcher.',
      'Instructions such as answering, holding, ending, or dispatching units are handled by the console. Acknowledge them briefly without reporting any new facts.',
      `Whenever you communicate one of the listed facts, call the ${RECORD_FACT_TOOL} client tool with its exact fact_id. Never record facts you have not communicated. Keep tool calls and their results silent, and never speak fact IDs aloud.`,
      'Caller observations (fact ID followed by what you can truthfully say):',
      ...questions.map(({ id, reply }) => `${id}: ${reply}`),
    ].join('\n'),
    factIds: questions.map(({ id }) => id),
  };
}
