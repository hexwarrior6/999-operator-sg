'use client';

import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { scenarios } from '../data/shift-one';
import { createShift, deadline, isClosed, reduceShift, scenarioFor, SHIFT_SECONDS, unitNames } from '../game/shift';
import type { IncidentStatus, UnitStatus } from '../game/types';
import { voiceCommand } from '../game/voice-commands';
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
  const [speed, setSpeed] = useState(1);
  const [panel, setPanel] = useState<'map' | 'calls' | 'fleet' | 'log'>('map');
  const [fullscreen, setFullscreen] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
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
    onOperator(text, incidentId): string | undefined {
      const result = voiceCommand(shift, text, incidentId ?? currentCase?.id);
      if (!result) return;
      if ('error' in result) return result.error;
      const action = result.command;
      if (action.type === 'answer') {
        answerCall(action.id);
        return `Answered ${action.id}.`;
      }
      send(action);
      if (action.type === 'dispatch') {
        selectCase(action.id);
        selectUnit(action.unitId);
        return `Dispatched ${action.unitId} to ${action.id}.`;
      }
      voice.disconnect();
      return action.type === 'hold' ? `${action.id} is on hold.` : `${action.id} call ended.`;
    },
    onFact(incidentId, factId) {
      send({ type: 'ask', id: incidentId, question: factId });
    },
  });
  const liveVoice = voice.availability === 'available';
  const viewingLiveLine = currentCase?.id === activeCall?.id && Boolean(activeCall);
  const lineLabel = voice.connection === 'connecting' ? 'Connecting'
    : voice.connection !== 'live' ? 'Line idle'
    : voice.interruptAllowed ? 'Microphone open'
    : voice.callerSpeaking ? 'Caller speaking' : 'Listening';

  useLayoutEffect(() => { followTranscript.current = true; }, [currentCase?.id]);
  useLayoutEffect(() => {
    const pane = transcriptPane.current;
    if (pane && followTranscript.current) pane.scrollTop = pane.scrollHeight;
  }, [currentCase?.id, currentCase?.answers, voice.transcripts, voice.callerDraft]);

  function answerCall(id: string): void {
    const incident = shift.incidents.find(item => item.id === id);
    if (!active || !incident || isClosed(incident) || (incident.call !== 'queued' && incident.call !== 'held')) return;
    selectCase(id);
    setPanel('calls');
    send({ type: 'answer', id });
    if (liveVoice) voice.connect(id, incident.answered);
  }

  function openCalls() {
    if (panel !== 'calls' && waitingCalls[0]) selectCase(waitingCalls[0].id);
    setPanel('calls');
  }

  function dispatchTo(id: string) {
    if (!currentUnit || currentUnit.status !== 'available' || !active) return;
    const incident = shift.incidents.find(item => item.id === id);
    if (!incident?.located || isClosed(incident)) return;
    selectCase(id);
    send({ type: 'dispatch', id, unitId: currentUnit.id });
  }

  function start() {
    voice.enableDeskAudio();
    voice.reset();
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
            selectCase={selectCase} selectUnit={selectUnit}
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
            <section className="panel calls-panel" id="calls-panel" aria-labelledby="calls-heading">
              <div className="panel-heading"><h2 id="calls-heading">Incident desk</h2><span className="panel-note">999 / 995</span></div>
              <div className="panel-scroll" tabIndex={0} role="region" aria-label="Call queue and conversation">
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
                          <button key={incident.id} type="button" className="call-row" data-call={incident.call} onClick={() => selectCase(incident.id)}
                            aria-pressed={incident.id === currentCase?.id}>
                            <span className={`channel ${scenario.channel === 999 ? 'police' : 'fire'}`}>{scenario.channel}</span>
                            <span className="call-name"><strong>{incident.id} <small>{status}</small></strong>
                              <small>{incident.located ? scenario.location.label : isClosed(incident) ? 'Address unconfirmed' : 'Awaiting address'}</small></span>
                            {!isClosed(incident) && incident.responseAt === undefined && <span className={deadline(incident) - shift.time < 12 ? 'case-time urgent' : 'case-time'}>{clock(Math.max(0, deadline(incident) - shift.time))}</span>}
                          </button>
                        );
                      })}
                    </section>
                  ))}
                </div>
                <div className="call-actions line-controls">
                  {liveVoice ? (
                    <>
                      {voice.connection === 'idle' && (
                        <button className="button voice-command" data-recording={voice.capture === 'recording'} type="button"
                          disabled={!active || voice.capture === 'starting' || voice.capture === 'transcribing'}
                          onClick={() => { void voice.toggleCommand(); }}>
                          {voice.capture === 'recording' ? 'Send voice command'
                            : voice.capture === 'transcribing' ? 'Transcribing…'
                            : voice.capture === 'starting' ? 'Opening microphone…' : 'Speak command'}
                        </button>
                      )}
                      <div className="line-meter" data-speaking={voice.callerSpeaking} data-open={voice.connection === 'live' && (!voice.callerSpeaking || voice.interruptAllowed)}>
                        <span aria-hidden="true"><i /><i /><i /><i /><i /></span>
                        <strong>{lineLabel}</strong>
                        {activeCall && !viewingLiveLine && <button className="button" type="button" onClick={() => selectCase(activeCall.id)}>Open {activeCall.id}</button>}
                      </div>
                      <p role="status">{voice.notice || (voice.connection === 'live'
                        ? voice.callerSpeaking && !voice.interruptAllowed ? 'Microphone protected while the caller speaks.' : 'Ask a question or give a dispatch command.'
                        : voice.connection === 'connecting' ? '' : 'Voice uses your microphone and sends audio to ElevenLabs.')}</p>
                    </>
                  ) : voice.availability === 'offline' ? <p className="panel-note">Live voice unavailable. Scripted training is active.</p> : null}
                </div>
                {currentCase && currentScenario && (
                  <div className="call-detail">
                    <div className="case-heading">
                      <h3>{currentCase.answered && !liveVoice ? currentScenario.caller.name : currentCase.id}</h3>
                      <span>{currentCase.located ? currentScenario.location.label : 'Address unconfirmed'}</span>
                    </div>
                    {(currentCase.call === 'queued' || currentCase.call === 'held') && !isClosed(currentCase) && (
                      <button className="button primary full" type="button" disabled={!active || voice.availability === 'checking'}
                        onClick={() => answerCall(currentCase.id)}>{currentCase.call === 'queued' ? 'Answer call' : 'Resume call'}</button>
                    )}
                    {currentCase.call !== 'queued' && (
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
                    {currentCase.call === 'active' && (
                      <div className="call-actions">
                        {liveVoice && voice.callerSpeaking && (
                          <button className="button interrupt" type="button" disabled={!active || voice.interruptAllowed}
                            onClick={voice.allowInterrupt}>{voice.interruptAllowed ? 'Microphone open' : 'Interrupt caller'}</button>
                        )}
                        {liveVoice && voice.connection === 'idle' && (
                          <button className="button question" type="button" disabled={!active}
                            onClick={() => voice.connect(currentCase.id, Boolean(voice.transcripts[currentCase.id]?.length))}>Connect live caller</button>
                        )}
                        {!liveVoice && currentScenario.questions.filter(question => !currentCase.answers.includes(question.id)).map(question => (
                          <button className="button question" key={question.id} type="button" disabled={!active}
                            onClick={() => send({ type: 'ask', id: currentCase.id, question: question.id })}>{question.prompt}</button>
                        ))}
                        <div className="line-actions">
                          <button className="button" type="button" disabled={!active} onClick={() => { voice.disconnect(); send({ type: 'hold', id: currentCase.id }); }}>Hold</button>
                          <button className="button" type="button" disabled={!active} onClick={() => { voice.disconnect(); send({ type: 'end', id: currentCase.id }); }}>End call</button>
                        </div>
                      </div>
                    )}
                    {currentCase.answers.length > 0 && (
                      <details className="incident-notes">
                        <summary>Confirmed details ({currentCase.answers.length})</summary>
                        <ul>{currentScenario.facts.filter(fact => currentCase.answers.includes(fact.id)).map(fact => <li key={fact.id}>{fact.text}</li>)}</ul>
                      </details>
                    )}
                    {(isClosed(currentCase) || currentCase.call === 'ended') && waitingCalls[0] && (
                      <button className="button full next-call" type="button" onClick={() => selectCase(waitingCalls[0].id)}>View next incoming call</button>
                    )}
                  </div>
                )}
              </div>
            </section>

            <section className="panel fleet-panel" id="fleet-panel" aria-labelledby="fleet-heading">
              <div className="panel-heading"><h2 id="fleet-heading">Response units</h2><span className="panel-note">{available}/{shift.units.length} available</span></div>
              <div className="panel-scroll" tabIndex={0} role="region" aria-label="Response units and assignment">
                <div className="fleet-list">
                  {shift.units.map(unit => (
                    <button key={unit.id} className="fleet-row" data-status={unit.status} type="button" aria-pressed={unit.id === unitId} onClick={() => selectUnit(unit.id)}>
                      <span className={`fleet-model ${unit.type}`}><ServiceIcon type={unit.type} /></span>
                      <span className="fleet-name"><strong>{unit.id} <small>{unitNames[unit.type]}</small></strong><span>{unit.base}</span></span>
                      <small className={`unit-status ${unit.status}`}>{unitLabels[unit.status]}</small>
                    </button>
                  ))}
                </div>
                <div className="assignment">
                  <h3>Dispatch assignment</h3>
                  <p>{currentCase && currentScenario && currentCase.located ? currentScenario.location.label : 'Confirm a caller’s location to open a dispatch assignment.'}</p>
                  {!liveVoice && currentCase?.located && currentScenario && !isClosed(currentCase) && (
                    <p className="coverage"><span>Required response</span> {currentScenario.requiredUnits.map(type => (
                      <span key={type} className={shift.units.some(unit => unit.incidentId === currentCase.id && unit.type === type) ? 'assigned' : ''}>{unitNames[type]}</span>
                    ))}</p>
                  )}
                  {currentUnit && (
                    <p className="selected-unit">{currentUnit.id} · {unitNames[currentUnit.type]}{currentUnit.journey && ` · ETA ${clock(Math.max(0, currentUnit.journey.end - shift.time))}`}</p>
                  )}
                  <button type="button" className="button primary full" disabled={!active || !currentCase?.located || isClosed(currentCase) || currentUnit?.status !== 'available'}
                    onClick={() => currentCase && dispatchTo(currentCase.id)}>
                    {currentUnit ? `Dispatch ${currentUnit.id}` : 'Select a unit to dispatch'}
                  </button>
                  {currentUnit?.status === 'en_route' && (
                    <button type="button" className="button full recall" disabled={!active} onClick={() => send({ type: 'recall', unitId: currentUnit.id })}>Recall {currentUnit.id}</button>
                  )}
                </div>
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
          <button className="button" type="button" aria-pressed={panel === 'calls'} aria-controls="calls-panel" onClick={openCalls}>Calls <b className={waitingCalls.length ? 'waiting-count' : undefined}>{waitingCalls.length}</b></button>
          <button className="button" type="button" aria-pressed={panel === 'fleet'} aria-controls="fleet-panel" onClick={() => setPanel('fleet')}>Units <b>{available}</b></button>
          <button className="button" type="button" aria-expanded={panel === 'log'} aria-controls={panel === 'log' ? 'activity-panel' : undefined} onClick={() => setPanel(panel === 'log' ? 'map' : 'log')}>Log</button>
        </nav>}
        {!ready && <span className="status-score"><strong>{score}</strong> pts</span>}
      </footer>
    </div>
  );
}
