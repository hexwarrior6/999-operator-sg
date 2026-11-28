'use client';

import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { scenarios } from '../data/shift-one';
import { createShift, deadline, isClosed, reduceShift, scenarioFor, SHIFT_SECONDS, unitNames } from '../game/shift';
import type { IncidentStatus, UnitStatus } from '../game/types';
import { canLearn, knownResponse, locationQuestion } from '../game/intake';
import { radioCallsigns, radioOrder, voiceCommand } from '../game/voice-commands';
import { crewFollowup, dispatchReadback, type CrewTransmission } from '../game/crew-radio';
import { radioContext, validateRadioOrder } from '../game/radio-orders';
import { SectorMap } from './sector-map';
import { ServiceIcon } from './service-icon';
import { useVoiceDesk } from './use-voice-desk';

const incidentLabels: Record<IncidentStatus, string> = {
  reported: 'Location unconfirmed', located: 'Location confirmed', dispatched: 'Units en route',
  responding: 'Partial response', on_scene: 'Crews on scene', resolved: 'Resolved', failed: 'Unresolved',
};
const unitLabels: Record<UnitStatus, string> = {
  available: 'Available', en_route: 'En route', on_scene: 'On scene', returning: 'Returning',
};
const phaseLabels = { ready: 'Standby', running: 'Shift live', paused: 'Shift paused', finished: 'Shift complete' };
const playbackSpeeds = [0.5, 1, 2, 4] as const;

function clock(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

export default function DispatchConsole() {
  const [shift, send] = useReducer(reduceShift, undefined, createShift);
  const [caseId, selectCase] = useState<string>();
  const [unitId, selectUnit] = useState<string>();
  const [operatorNotes, setOperatorNotes] = useState<Record<string, string>>({});
  const [crewRadio, setCrewRadio] = useState<Record<string, { incidentId: string; transmission: CrewTransmission }>>({});
  const [speed, setSpeed] = useState(1);
  const [panel, setPanel] = useState<'map' | 'calls' | 'fleet' | 'log'>('map');
  const [callView, setCallView] = useState<'queue' | 'transcript' | 'notes'>('queue');
  const [fullscreen, setFullscreen] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const callHeading = useRef<HTMLHeadingElement>(null);
  const focusCallHeading = useRef(false);
  const transcriptPane = useRef<HTMLDivElement>(null);
  const followTranscript = useRef(true);

  useEffect(() => {
    if (shift.phase !== 'running') return;
    const timer = window.setInterval(() => send({ type: 'tick' }), 1000 / speed);
    return () => window.clearInterval(timer);
  }, [shift.phase, speed]);

  useEffect(() => {
    const update = () => setFullscreen(Boolean(document.fullscreenElement));
    setCanFullscreen(Boolean(document.fullscreenEnabled));
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setCanFullscreen(false);
    }
  }

  const currentCase = shift.incidents.find(incident => incident.id === caseId) ??
    shift.incidents.find(incident => !isClosed(incident)) ?? shift.incidents.at(-1);
  const currentUnit = shift.units.find(unit => unit.id === unitId);
  const currentScenario = currentCase && scenarioFor(currentCase.id);
  const active = shift.phase === 'running';
  const finished = shift.phase === 'finished';
  const ready = shift.phase === 'ready';
  const score = shift.incidents.reduce((sum, incident) => sum + incident.score, 0);
  const resolved = shift.incidents.filter(incident => incident.status === 'resolved').length;
  const available = shift.units.filter(unit => unit.status === 'available').length;
  const waitingCalls = shift.incidents.filter(incident => incident.call === 'queued');
  const activeCall = shift.incidents.find(incident => incident.call === 'active');
  const queue = [
    { label: 'Incoming', cases: waitingCalls },
    { label: 'In progress', cases: shift.incidents.filter(item => item.call !== 'queued' && !isClosed(item)) },
    { label: 'Closed', cases: shift.incidents.filter(isClosed) },
  ];
  const voice = useVoiceDesk({
    running: active,
    activeCallId: activeCall?.id,
    waitingCallId: waitingCalls[0]?.id,
    onRadioFocus: holdCurrentCall,
    onOperator(text, incidentId): string | undefined {
      const result = voiceCommand(shift, text, incidentId ?? currentCase?.id);
      if (!result) return;
      if ('error' in result) return result.error;
      const action = result.command;
      if (action.type === 'answer') {
        answerCall(action.id);
        return `Answered ${action.id}.`;
      }
      if (action.type === 'dispatch') {
        dispatchUnit(action.id, action.unitId, text);
        return `${action.unitId} en route to Point ${scenarioFor(action.id).point}.`;
      }
      send(action);
      voice.disconnect();
      return action.type === 'hold' ? `${action.id} is on hold.` : `${action.id} call ended.`;
    },
    getRadioContext: (incidentId, targetUnit) => radioContext(shift, incidentId, targetUnit),
    onRadioOrder(order, text) {
      const result = validateRadioOrder(shift, order);
      if (!result.ok) return result;
      const action = result.command;
      if (action?.type === 'dispatch' && order.action === 'dispatch') {
        dispatchUnit(action.id, action.unitId, text, { access: order.access });
      } else if (action) {
        return { ...result, afterReply: () => {
          if (action.type === 'answer') answerCall(action.id);
          else {
            send(action);
            voice.disconnect();
          }
        } };
      } else if (order.action === 'status' || order.action === 'access') {
        const crew = shift.units.find(unit => unit.id === order.unitId);
        const incidentId = crew?.incidentId;
        if (incidentId) {
          selectUnit(order.unitId);
          setCrewRadio(previous => ({
            ...previous,
            [order.unitId]: { incidentId, transmission: {
              reply: '',
              needsAccess: order.action === 'status' && (previous[order.unitId]?.transmission.needsAccess ?? false),
            } },
          }));
        }
      }
      return result;
    },
    onFact(incidentId, factId) {
      send({ type: 'ask', id: incidentId, question: factId });
    },
  });
  const liveVoice = voice.availability === 'available';
  const radioBusy = voice.capture !== 'idle';
  const viewingLiveLine = currentCase?.id === activeCall?.id && Boolean(activeCall);
  const pendingQuestions = currentCase && currentScenario
    ? currentScenario.questions.filter(question => canLearn(question, currentCase.answers)) : [];
  const nextLocationQuestion = currentCase && currentScenario
    ? locationQuestion(currentScenario, currentCase.answers) : undefined;
  const response = currentCase && currentScenario ? knownResponse(currentScenario, currentCase.answers) : [];
  const dispatchCase = currentCase?.located && !isClosed(currentCase) ? currentCase : undefined;
  const canSendUnit = active && dispatchCase && currentUnit?.status === 'available';
  const crewLine = currentUnit && crewRadio[currentUnit.id];
  const crewIncident = shift.incidents.find(item => item.id === currentUnit?.incidentId && !isClosed(item));
  const crewMessage = crewLine?.incidentId === crewIncident?.id ? crewLine?.transmission : undefined;
  const spokenHints = [
    ...(nextLocationQuestion ? [nextLocationQuestion.prompt] : []),
    ...pendingQuestions.filter(question => question !== nextLocationQuestion).map(question => question.prompt),
    'Can you tell me if anything has changed?',
    'Can you stay on the line with me?',
    'Is there anything else the crew should know?',
  ].slice(0, 3);
  const locationNeeded = nextLocationQuestion?.id === 'landmark' ? 'Landmark name needed'
    : nextLocationQuestion?.id === 'location' ? 'Meeting point needed' : 'Area not confirmed';
  const lineLabel = voice.connection === 'connecting' ? 'Connecting'
    : voice.connection !== 'live' ? 'Line idle'
    : voice.interruptAllowed ? 'Microphone open'
    : voice.callerSpeaking ? 'Caller speaking' : 'Listening';

  useLayoutEffect(() => {
    followTranscript.current = true;
    if (focusCallHeading.current) {
      callHeading.current?.focus();
      focusCallHeading.current = false;
    }
  }, [currentCase?.id, callView]);
  useLayoutEffect(() => {
    const pane = transcriptPane.current;
    if (pane && followTranscript.current) pane.scrollTop = pane.scrollHeight;
  }, [callView, currentCase?.id, currentCase?.answers, voice.transcripts, voice.callerDraft]);

  function answerCall(id: string): void {
    const incident = shift.incidents.find(item => item.id === id);
    if (!active || voice.isUsingRadio() || !incident || isClosed(incident) || (incident.call !== 'queued' && incident.call !== 'held')) return;
    showCall(id);
    send({ type: 'answer', id });
    if (liveVoice) voice.connect(id, incident.answered, incident.answers);
  }

  function showCall(id: string) {
    focusCallHeading.current = currentCase?.id !== id || callView !== 'transcript';
    selectCase(id);
    setCallView('transcript');
    setPanel('calls');
  }

  function openQueue() {
    focusCallHeading.current = true;
    setCallView('queue');
  }

  function holdCurrentCall() {
    if (!activeCall) return;
    voice.disconnect();
    send({ type: 'hold', id: activeCall.id });
  }

  function dispatchUnit(id: string, targetUnit: string, order?: string, agent?: { access?: string }) {
    const unit = shift.units.find(item => item.id === targetUnit);
    if (!unit || unit.status !== 'available' || !active) return;
    const incident = shift.incidents.find(item => item.id === id);
    if (!incident?.located || isClosed(incident)) return;
    holdCurrentCall();
    selectCase(id);
    selectUnit(unit.id);
    const transmission = agent
      ? { reply: '', needsAccess: agent.access?.toLowerCase().trim() !== scenarioFor(id).radioLocation.toLowerCase() }
      : dispatchReadback(unit, id, order ?? `${unit.id}, head to Point ${scenarioFor(id).point}.`);
    setCrewRadio(previous => ({ ...previous, [unit.id]: { incidentId: id, transmission } }));
    send({ type: 'dispatch', id, unitId: unit.id });
  }

  function dispatchTo(id: string) {
    if (currentUnit) dispatchUnit(id, currentUnit.id);
  }

  function talkToCrew(text: string, selectedUnit?: string) {
    if (!active) return false;
    const targetUnit = radioCallsigns(text)[0] ?? selectedUnit;
    const pending = targetUnit && crewRadio[targetUnit]?.transmission.needsAccess;
    const exchange = crewFollowup(shift, text, targetUnit, Boolean(pending));
    if (!exchange?.unit.incidentId) return false;
    holdCurrentCall();
    const { unit, transmission } = exchange;
    const incidentId = exchange.unit.incidentId;
    selectUnit(unit.id);
    setCrewRadio(previous => ({ ...previous, [unit.id]: { incidentId, transmission } }));
    return true;
  }

  function start() {
    voice.enableDeskAudio();
    voice.reset();
    setOperatorNotes({});
    setCrewRadio({});
    setCallView('queue');
    setPanel('calls');
    selectCase(undefined);
    selectUnit(undefined);
    setSpeed(liveVoice ? 0.5 : 1);
    send({ type: finished ? 'reset' : 'start' });
    if (finished) send({ type: 'start' });
  }

  return (
    <div className="console" data-phase={shift.phase} data-workstation={!ready && !finished} data-panel={ready || finished ? 'map' : panel}>
      <header className="masthead">
        <div className="masthead-inner">
          <div className="brand">
            <div className="agency-mark" aria-hidden="true"><span>S</span><i /></div>
            <div>
              <p className="overline">Straits Response Bureau</p>
              <h1>999 Operator<span>: Live Dispatch</span></h1>
            </div>
          </div>
          <div className="header-controls">
            <div className="shift-readout">
              <span className={`shift-state ${shift.phase}`} aria-live="polite"><i />{phaseLabels[shift.phase]}</span>
              <span className="shift-clock" aria-label={`Elapsed time ${clock(shift.time)} of ${clock(SHIFT_SECONDS)}`}>{clock(shift.time)} <small>/ {clock(SHIFT_SECONDS)}</small></span>
            </div>
            {!ready && !finished && (
              <div className="play-controls">
                <fieldset className="speed-control">
                  <legend className="visually-hidden">Simulation speed</legend>
                  {playbackSpeeds.map(rate => (
                    <label key={rate}>
                      <input className="visually-hidden" type="radio" name="simulation-speed" value={rate}
                        checked={speed === rate} onChange={() => setSpeed(rate)} />
                      <span>{rate}×</span>
                    </label>
                  ))}
                </fieldset>
                <button className="button" type="button" onClick={() => send({ type: active ? 'pause' : 'resume' })}>{active ? 'Pause' : 'Resume'}</button>
              </div>
            )}
            {canFullscreen && <button className="button fullscreen-button" type="button" onClick={toggleFullscreen}
              aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'} title={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}>⛶</button>}
          </div>
        </div>
      </header>

      <main className="workspace">
        {!ready && !finished && (
          <progress className="shift-progress" max={SHIFT_SECONDS} value={shift.time} aria-label="Shift progress" />
        )}
        <div className="console-grid">
          <SectorMap shift={shift} selectedCase={currentCase?.id} selectedUnit={unitId}
            selectCase={showCall} selectUnit={selectUnit}
            dispatchTo={active && currentUnit?.status === 'available' ? dispatchTo : undefined} />

          {ready && (
            <section className="shift-intro" aria-labelledby="shift-heading">
              <p className="overline">Singapore dispatch</p>
              <h2 id="shift-heading">Evening<br />watch</h2>
              <p className="shift-brief">Take the call, find the location and get the right crew on the road.</p>
              <ul className="shift-channels" aria-label="Emergency lines">
                <li><span className="channel police">999</span> Police</li>
                <li><span className="channel fire">995</span> Fire &amp; medical</li>
              </ul>
              <button className="button primary shift-start" type="button" onClick={start}>Start shift <span aria-hidden="true">→</span></button>
            </section>
          )}

          {finished && (
            <section className="debrief" aria-labelledby="debrief-heading" aria-live="polite" tabIndex={0}>
              <div><h2 id="debrief-heading">Shift debrief</h2><p>{resolved} of {scenarios.length} incidents resolved · {score} points</p></div>
              <ul>{shift.incidents.map(incident => (
                <li key={incident.id}><span>{scenarioFor(incident.id).title}</span><strong>{incidentLabels[incident.status]} · {incident.score} pts</strong></li>
              ))}</ul>
              <button className="button primary" type="button" onClick={start}>Replay shift</button>
            </section>
          )}

          {!ready && !finished && <>
            <section className="panel calls-panel" id="calls-panel" data-view={callView} aria-labelledby="calls-heading">
              <div className="panel-heading">
                {callView === 'queue' ? <h2 id="calls-heading" tabIndex={-1} ref={callHeading}>Call queue</h2>
                  : <><button className="button queue-back" type="button" onClick={openQueue} aria-label="Back to call queue">← Queue</button>
                    <h2 id="calls-heading" tabIndex={-1} ref={callHeading}>{currentCase?.id}</h2></>}
                <span className="panel-note">{waitingCalls.length ? `${waitingCalls.length} ringing` : '999 / 995'}</span>
              </div>
              {callView === 'queue' || !currentCase || !currentScenario ? (
                <div className="queue-body">
                  <div className="call-list" aria-label="Incident queue">
                    {queue.filter(group => group.cases.length > 0).map(group => (
                      <section key={group.label} aria-label={group.label}>
                        <h3 className="queue-label">{group.label} <span>{group.cases.length}</span></h3>
                        {group.cases.map(incident => {
                          const scenario = scenarioFor(incident.id);
                          const status = isClosed(incident) ? incidentLabels[incident.status]
                            : incident.call === 'queued' ? 'Ringing'
                            : incident.call === 'active' ? 'On line'
                            : incident.call === 'held' ? 'On hold'
                            : incident.status === 'located' ? 'Dispatch pending' : incidentLabels[incident.status];
                          return (
                            <button key={incident.id} type="button" className="call-row" data-call={incident.call} onClick={() => showCall(incident.id)}>
                              <span className={`channel ${scenario.channel === 999 ? 'police' : 'fire'}`}>{scenario.channel}</span>
                              <span className="call-name"><strong>{incident.id} <small>{status}</small></strong>
                                <small>{incident.located ? `Point ${scenario.point} · ${scenario.location.label}` : incident.answers.includes('area') ? scenario.searchArea.label : isClosed(incident) ? 'Address unconfirmed' : 'Awaiting address'}</small></span>
                              {!isClosed(incident) && incident.responseAt === undefined && <span className={deadline(incident) - shift.time < 12 ? 'case-time urgent' : 'case-time'}>{clock(Math.max(0, deadline(incident) - shift.time))}</span>}
                            </button>
                          );
                        })}
                      </section>
                    ))}
                  </div>
                  {!shift.incidents.length && <p className="queue-empty">Waiting for an incoming call.</p>}
                  {voice.availability === 'offline' && <p className="queue-empty">Scripted training · live voice offline</p>}
                </div>
              ) : (
                <div className="call-detail">
                  <div className="call-summary">
                    <div className="case-heading">
                      <h3>{currentCase.answered && !liveVoice ? currentScenario.caller.name : currentCase.call === 'queued' ? 'Incoming call' : 'Caller'}</h3>
                      <span>{currentCase.located ? `Point ${currentScenario.point} · ${currentScenario.radioLocation}` : currentCase.answers.includes('area') ? currentScenario.searchArea.label : 'Location unconfirmed'}</span>
                    </div>
                    {currentCase.call === 'held' && !isClosed(currentCase) && (
                      <p className="call-hold-status" role="status">On hold · caller audio disconnected</p>
                    )}
                    {liveVoice && viewingLiveLine && (
                      <div className="call-line-status">
                        <div className="line-meter" data-speaking={voice.callerSpeaking} data-open={voice.connection === 'live' && (!voice.callerSpeaking || voice.interruptAllowed)}>
                          <span aria-hidden="true"><i /><i /><i /><i /><i /></span>
                          <strong>{lineLabel}</strong>
                        </div>
                        {voice.connection === 'idle' ? (
                          <button className="button line-interrupt" type="button" disabled={!active}
                            onClick={() => voice.connect(currentCase.id, Boolean(voice.transcripts[currentCase.id]?.length), currentCase.answers)}>Reconnect</button>
                        ) : (
                          <button className="button line-interrupt" type="button" aria-label="Interrupt caller"
                            disabled={!active || voice.connection !== 'live' || !voice.callerSpeaking || voice.interruptAllowed}
                            onClick={voice.allowInterrupt}>Interrupt</button>
                        )}
                        {voice.notice && <p role="status">{voice.notice}</p>}
                      </div>
                    )}
                    {currentCase.answered && (
                      <div className="call-tabs" role="group" aria-label="Call view">
                        <button className="button" type="button" aria-pressed={callView === 'transcript'} onClick={() => setCallView('transcript')}>Conversation</button>
                        <button className="button" type="button" aria-pressed={callView === 'notes'} onClick={() => setCallView('notes')}>Notes{currentCase.answers.length ? ` (${currentCase.answers.length})` : ''}</button>
                      </div>
                    )}
                  </div>
                  {callView === 'notes' && (
                    <div className="call-notes" tabIndex={0} role="region" aria-label="Case notes">
                      {currentCase.answers.length
                        ? <ul>{currentScenario.facts.filter(fact => currentCase.answers.includes(fact.id)).map(fact => <li key={fact.id}>{fact.text}</li>)}</ul>
                        : <p>No confirmed details yet.</p>}
                      <label className="operator-notes">
                        Your notes
                        <textarea rows={3} maxLength={320} value={operatorNotes[currentCase.id] ?? ''}
                          onChange={event => { const text = event.target.value; setOperatorNotes(notes => ({ ...notes, [currentCase.id]: text })); }}
                          placeholder="Add a detail for this call" />
                      </label>
                    </div>
                  )}
                  {callView === 'transcript' && currentCase.call !== 'queued' && (
                    <div className="transcript" role="log" aria-label="Call transcript" tabIndex={0} ref={transcriptPane}
                      onScroll={({ currentTarget: pane }) => { followTranscript.current = pane.scrollHeight - pane.clientHeight - pane.scrollTop < 24; }}>
                      {liveVoice ? voice.transcripts[currentCase.id]?.map(({ speaker, text }, index) => (
                        <div className="exchange" data-speaker={speaker} key={index}><small>{speaker === 'operator' ? 'Operator' : 'Caller'}</small><p>{text}</p></div>
                      )) : currentCase.answered && <p>{currentScenario.caller.opening}</p>}
                      {liveVoice && viewingLiveLine && voice.callerDraft && (
                        <div className="exchange caller-draft" data-speaker="caller" aria-hidden="true"><small>Caller</small><p>{voice.callerDraft}</p></div>
                      )}
                      {!liveVoice && currentCase.answers.map(id => {
                        const question = currentScenario.questions.find(item => item.id === id);
                        return question && <div className="exchange" key={id}><small>{question.prompt}</small><p>{question.reply}</p></div>;
                      })}
                      {isClosed(currentCase) && <p>{incidentLabels[currentCase.status]} · {currentCase.score} points</p>}
                    </div>
                  )}
                  {(currentCase.call === 'queued' || currentCase.call === 'held') && !isClosed(currentCase) && (
                    <div className="call-footer">
                      <button className="button primary full" type="button" disabled={!active || radioBusy || voice.availability === 'checking'}
                        onClick={() => answerCall(currentCase.id)}>{currentCase.call === 'queued' ? 'Answer call' : 'Resume call'}</button>
                    </div>
                  )}
                  {currentCase.call === 'active' && (
                    <div className="call-actions call-footer">
                      {callView === 'transcript' && (liveVoice ? (
                        <div className="call-hints">
                          <h4>Suggested questions</h4>
                          {spokenHints.map(hint => (
                            <button className="button question" key={hint} type="button"
                              disabled={!active || voice.connection !== 'live' || voice.callerSpeaking || voice.capture !== 'idle'}
                              onClick={() => voice.ask(currentCase.id, hint)}>{hint}</button>
                          ))}
                        </div>
                      ) : pendingQuestions.length > 0 && (
                        <div className="call-hints">
                          <h4>Ask the caller</h4>
                          {pendingQuestions.slice(0, 3).map(question => (
                            <button className="button question" key={question.id} type="button" disabled={!active}
                              onClick={() => send({ type: 'ask', id: currentCase.id, question: question.id })}>{question.prompt}</button>
                          ))}
                        </div>
                      ))}
                      <div className="line-actions">
                        <button className="button" type="button" disabled={!active} onClick={holdCurrentCall}>Hold</button>
                        <button className="button" type="button" disabled={!active} onClick={() => { voice.disconnect(); send({ type: 'end', id: currentCase.id }); }}>End call</button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            <section className="panel fleet-panel" id="fleet-panel" aria-labelledby="fleet-heading">
              <div className="panel-heading"><h2 id="fleet-heading">Dispatch radio</h2><span className="panel-note">{available}/{shift.units.length} available</span></div>
              <div className="fleet-list panel-scroll" tabIndex={0} role="region" aria-label="Response units">
                {shift.units.map(unit => (
                  <button key={unit.id} className="fleet-row" data-status={unit.status} type="button" aria-pressed={unit.id === unitId} onClick={() => selectUnit(unit.id)}>
                    <span className={`fleet-model ${unit.type}`}><ServiceIcon type={unit.type} /></span>
                    <span className="fleet-name"><strong>{unit.id} <small>{unitNames[unit.type]}</small></strong><span>{unit.base}</span></span>
                    <small className={`unit-status ${unit.status}`}>{unitLabels[unit.status]}</small>
                  </button>
                ))}
              </div>
              <div className="assignment">
                <div className="dispatch-target">
                  <span className="overline">Destination</span>
                  <strong>{dispatchCase && currentScenario ? `Point ${currentScenario.point} · ${currentScenario.radioLocation}`
                    : currentCase && !isClosed(currentCase) ? locationNeeded : 'Awaiting confirmed location'}</strong>
                </div>
                {dispatchCase && response.length > 0 && (
                  <p className="coverage"><span>Requested</span> {response.map(type => (
                    <span key={type} className={shift.units.some(unit => unit.incidentId === dispatchCase.id && unit.type === type) ? 'assigned' : ''}>{unitNames[type]}</span>
                  ))}</p>
                )}
                {dispatchCase && currentUnit?.status === 'available' && (
                  <p className="radio-brief">{radioOrder(currentUnit, dispatchCase.id)}</p>
                )}
                {currentUnit?.journey && (
                  <p className="selected-unit">{currentUnit.id} · {unitLabels[currentUnit.status]} · ETA {clock(Math.max(0, currentUnit.journey.end - shift.time))}</p>
                )}
                <div className="radio-actions">
                  {liveVoice && (
                    <button className="button voice-command" data-recording={voice.capture === 'recording'} type="button"
                      disabled={!active || (radioBusy && voice.capture !== 'recording')}
                      onClick={() => { void voice.toggleCommand(currentCase?.id, currentUnit?.id); }}>
                      {voice.capture === 'recording' ? 'Transmit'
                        : voice.capture === 'transcribing' ? 'Transcribing…'
                        : voice.capture === 'radio' ? 'Awaiting reply…'
                        : voice.capture === 'starting' ? 'Opening mic…' : 'Speak on radio'}
                    </button>
                  )}
                  {currentUnit?.status === 'en_route' ? (
                    <button type="button" className="button recall" disabled={!active || radioBusy} onClick={() => {
                      holdCurrentCall();
                      send({ type: 'recall', unitId: currentUnit.id });
                    }}>Recall {currentUnit.id}</button>
                  ) : (
                    <button type="button" className="button primary" disabled={!canSendUnit || radioBusy}
                      onClick={() => dispatchCase && dispatchTo(dispatchCase.id)}>
                      {currentUnit ? `Send ${currentUnit.id}` : 'Select a unit'}
                    </button>
                  )}
                </div>
                {crewMessage && currentUnit && crewIncident && (
                  <div className="crew-radio">
                    {crewMessage.operator && <p className="crew-order"><span>Dispatch</span> {crewMessage.operator}</p>}
                    {crewMessage.reply && <div className="crew-exchange" role="status" aria-label={`${currentUnit.id} radio reply`}>
                      <strong>{currentUnit.id}</strong>
                      <p>{crewMessage.reply}</p>
                    </div>}
                    <div className="crew-actions">
                      {crewMessage.needsAccess && (
                        <button className="button" type="button" disabled={!active || radioBusy}
                          onClick={() => talkToCrew(`Use ${scenarioFor(crewIncident.id).radioLocation}.`, currentUnit.id)}>Relay access</button>
                      )}
                      <button className="button" type="button" disabled={!active || radioBusy}
                        onClick={() => talkToCrew('What’s your status?', currentUnit.id)}>Ask for update</button>
                    </div>
                  </div>
                )}
                {voice.radioSpoken && <p className="crew-order"><span>Dispatch</span> {voice.radioSpoken}</p>}
                <p className="radio-notice" role="status">{voice.radioNotice}</p>
              </div>
            </section>

            {panel === 'log' && (
              <section className="panel activity-panel" id="activity-panel" aria-labelledby="activity-heading">
                <div className="panel-heading"><h2 id="activity-heading">Activity log</h2>
                  <button className="button" type="button" onClick={() => setPanel('map')} aria-label="Close activity log">×</button></div>
                <ol className="activity-list panel-scroll" tabIndex={0} aria-label="Latest activity first">
                  {[...shift.log].reverse().map((entry, index) => (
                    <li key={shift.log.length - index}><time>{clock(entry.time)}</time><span>{entry.text}</span></li>
                  ))}
                </ol>
              </section>
            )}
          </>}
        </div>
      </main>

      <footer className="status-bar">
        <span className="simulation-label">Fictional simulation{(voice.connection === 'live' || voice.capture === 'recording') && ' · Mic live'}</span>
        {!ready && !finished && <nav className="panel-nav" aria-label="Game panels">
          <button className="button" type="button" aria-pressed={panel === 'map'} onClick={() => setPanel('map')}>Map</button>
          <button className="button" type="button" aria-pressed={panel === 'calls'} aria-controls="calls-panel" onClick={() => setPanel('calls')}>Calls <b className={waitingCalls.length ? 'waiting-count' : undefined}>{waitingCalls.length}</b></button>
          <button className="button" type="button" aria-pressed={panel === 'fleet'} aria-controls="fleet-panel" onClick={() => setPanel('fleet')}>Dispatch <b>{available}</b></button>
          <button className="button" type="button" aria-expanded={panel === 'log'} aria-controls={panel === 'log' ? 'activity-panel' : undefined} onClick={() => setPanel(panel === 'log' ? 'map' : 'log')}>Log</button>
        </nav>}
        {!ready && <span className="status-score"><strong>{score}</strong> pts</span>}
      </footer>
    </div>
  );
}
