import type { Question, ShiftScenario } from '../data/shift-one';

export function canLearn(question: Question, answers: readonly string[]) {
  return !answers.includes(question.id) && (!question.requires || answers.includes(question.requires));
}

export function knownResponse(scenario: ShiftScenario, answers: readonly string[]) {
  return [...new Set(scenario.questions.flatMap(question =>
    question.response && answers.includes(question.id) ? [question.response] : [],
  ))];
}

export function isLocationClue(id: string) {
  return id === 'area' || id === 'landmark' || id === 'location';
}

export function locationQuestion(scenario: ShiftScenario, answers: readonly string[]) {
  return scenario.questions.find(question =>
    isLocationClue(question.id) && canLearn(question, answers),
  );
}

export function heardLocation(scenario: ShiftScenario, speech: string) {
  const clauses = speech.toLowerCase().replace(/[’']/g, '').split(/(?<=[?])|[.!;,\n]|\bbut\b/)
    .filter(clause => !clause.endsWith('?') && !/\b(?:not|never|dont|cant|isnt|arent|couldnt|maybe|possibly|might|if|whether|used to|going to|heading to)\b/.test(clause))
    .map(clause => ` ${clause.replace(/[^a-z0-9]+/g, ' ').trim()} `);
  return scenario.questions.filter(question => question.locationPhrases?.some(phrase =>
    clauses.some(clause => clause.includes(` ${phrase.toLowerCase()} `)),
  )).map(question => question.id);
}
