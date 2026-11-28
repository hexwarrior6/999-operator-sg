import type { ShiftScenario } from '../data/shift-one';

export const RECORD_FACT_TOOL = 'record_fact';

export function callerContext(scenario: ShiftScenario, resuming: boolean, expressive = false) {
  const { caller, questions } = scenario;
  return {
    firstMessage: resuming ? 'Hello? Can you still hear me?' : caller.opening,
    voiceId: scenario.delivery.voiceId,
    prompt: [
      'Play a fictional caller on a Singapore emergency dispatch training line.',
      `Your name is ${caller.name}. Your role and demeanor: ${caller.personality}.`,
      `Performance direction: ${scenario.delivery.direction} Convey it through wording, sentence length, and pauses. The caller should sound more settled after the operator confirms where help is going. Never read the performance direction aloud.`,
      expressive
        ? 'Use at most one short audio tag where it changes delivery naturally, such as [anxious] when first describing danger, [slow] when reading a sign, or [relieved] when help is on the way. Leave routine replies untagged.'
        : 'Do not output bracketed audio cues. Use natural phrasing and pauses to convey emotion.',
      'Reply immediately in one or two short, natural sentences, like a person on the phone. Answer the question directly without repeating it or adding generic acknowledgements. Speak only from your own knowledge below. If you do not know, say so. Never make up additional facts or act as the dispatcher.',
      'Sound like a real person looking around. Vary your wording, admit uncertainty, and answer what was asked. For a broad location question, start with the area and offer one new clue at a time. When asked what the sign says or what the station, building, or market is called, read the exact name from the landmark observation, even if you already mentioned an entrance. When asked where crews should meet you or where inside you are, give the meeting point from the location observation. Never substitute a detail about the entrance for the venue name.',
      'Questions about injuries or what is happening can be answered at any point. When the operator reads back a detail, confirm it only if it matches your observations.',
      'Instructions such as answering, holding, ending, or dispatching units are handled by the console. Acknowledge them briefly without reporting any new facts.',
      `Use the structured ${RECORD_FACT_TOOL} tool for newly disclosed facts. When a tool result arrives, do not announce it or restart the answer. If you already said the answer this turn, finish without saying it again. If you have not spoken yet, give the answer once. Repeat an earlier detail only if the operator explicitly asks to verify it. Never output tool syntax or record unrelated facts.`,
      'Caller observations (fact ID followed by what you can truthfully say):',
      ...questions.map(({ id, prompt, reply }) => `${id} (answers “${prompt}”): ${reply}`),
    ].join('\n'),
    factIds: questions.map(({ id }) => id),
    factPrerequisites: Object.fromEntries(questions.flatMap(({ id, requires }) => requires ? [[id, requires]] : [])),
  };
}
