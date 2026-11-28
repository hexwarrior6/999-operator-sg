# Architecture

## Principle

Keep deterministic simulation independent of AI and presentation. UI actions and later AI tool calls use the same validated command interface.

```mermaid
flowchart TD
  UI[Dispatch console] --> A[Interaction adapter]
  V[Future voice provider] --> A
  A --> E[Game engine]
  D[Scenario data] --> E
  E --> S[Game state]
  S --> UI
```

## Modules

| Module | Responsibility |
|---|---|
| src/app | Next.js pages and layout |
| src/game | Domain types, commands, simulation rules and scoring |
| src/data | Authored scenario and location fixtures |
| src/ai | Provider-independent caller/voice interface |
| public | Original or licensed assets |

Planned commands: start shift, advance simulation time, answer/hold/end call, reveal confirmed facts, dispatch unit, cancel dispatch and end shift. Validate state transitions and unit availability centrally. Use an explicit simulation clock and seeded scenario selection for reproducible tests. Keep scenario truth separate from visible player knowledge.

## Map and movement

MapLibre renders the [bundled Singapore map](../public/map/NOTICE.md) as local GeoJSON. The extract includes connecting roads and the access streets used by the game. The map projects fictional bases and incidents onto road nodes and advances each vehicle along a bundled route using the simulation's travel progress. The simulation owns travel durations. Map data and routes are served by the app, with data attribution shown on the map.

## AI integration boundary

The caller adapter accepts scenario context and the current conversation, and returns a caller response plus candidate fact IDs. Validate fact IDs against the active scenario before committing them. The adapter may suggest structured commands; only validated commands change game state. Do not send hidden facts to the UI. For the prototype the browser may hold scenario truth; a production multiplayer version would need server authority.

Voice adapters may be implemented with OpenAI Realtime, ElevenLabs or Inworld after checking available hackathon credentials. Keep permanent API keys server-side; never expose them through NEXT_PUBLIC variables. Obtain microphone consent, disclose provider processing and avoid application-side storage of raw audio. Verify provider retention settings before public testing.

## Testing

Test illegal transitions, occupied-unit assignment, multi-unit requirements, travel time, deadline failures, repeatable scoring and restart behavior. Verify one full shift without network access before integrating voice. Build and typecheck on every integration milestone.
