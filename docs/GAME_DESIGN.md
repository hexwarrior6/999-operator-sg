# Game design

## Concept

999 Operator: Live Dispatch is a single-player emergency dispatch strategy game. The player operates a fictional unified emergency control centre in Singapore. Calls, unit movements and outcomes are simulated. 999 represents police calls and 995 represents fire and medical calls.

## Core loop

1. Start a shift with a limited fleet of available units.
2. Receive a call and choose whether to answer, hold or prioritize it.
3. Ask the caller for location, incident details and severity. Initially use scripted text questions and answers.
4. Confirm the simulated incident location and dispatch suitable units by selecting them and the incident on the map.
5. Units travel, arrive, resolve the incident and become available again. Additional calls can arrive while units are occupied.
6. Complete the shift and review the score and incident timeline.

## First playable scope

- One Singapore-inspired map, initially using simulated coordinates and road connections.
- Three incident categories: fire, medical and public safety.
- Three unit types: police, fire engine and ambulance.
- At least three authored fictional scenarios: HDB smoke report, medical incident near an MRT station, and public safety disturbance at a hawker centre.
- A call queue, a selected call panel, a map, fleet status, countdowns and end-of-shift results.
- Mouse-driven dispatch and scripted dialogue; no live telephone connection or AI dependency.

## State model

Call states: queued, active, held, ended. Incident states: reported, located, dispatched, responding, on_scene, resolved, failed. Unit states: available, en_route, on_scene, returning. A call ending does not automatically resolve an incident. An incident may need more than one unit type. An occupied unit cannot be assigned twice.

Scenario records contain an ID, fictional location, category, caller profile, initial statement, hidden facts, scripted answers, required unit types, urgency, response deadline and resolution duration. Only discovered facts are shown to the player. The engine, not the caller, determines incident outcomes.

## Scoring proposal

A successful incident earns up to 100 points: 50 for correct unit coverage, 30 for response time and 20 for essential information gathered. Failed incidents earn zero. Incorrect unnecessary dispatches can incur a configurable penalty. This is a gameplay scoring model, not an assessment of real-world emergency competence.

## Presentation

Desktop-first dark dispatch console. Central map; left call queue and conversation; right fleet and incident details; top shift clock and score. Use original generic unit icons and fictional incident labels. Singapore districts may be named, but do not associate invented crimes with identifiable private addresses or people.

## Voice expansion

AI callers roleplay only the facts they know. Natural questions reveal additional details. The voice interface can transcribe calls and expose structured discoveries to the engine. The player remains responsible for decisions. No actual emergency calls, official logos or real emergency protocols are simulated as authoritative advice.
