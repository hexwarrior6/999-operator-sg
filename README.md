# 999 Operator: Singapore

**A real-time emergency dispatch simulation game set in Singapore.**

An independent hackathon project in which players act as emergency dispatchers, receive simulated calls, identify incidents, establish locations and coordinate police, fire and medical units under time and resource constraints.

## Gameplay

- Singapore-inspired districts, roads and landmarks.
- Simulated 999 police and 995 fire/medical call queues in a fictional unified control centre.
- Resource dispatch, unit movement, response deadlines and shift scoring.
- Live callers answer spoken questions and reveal details. The operator can answer, hold, hang up and dispatch by voice.

## Development status

The first playable shift includes three fictional incidents on an interactive Singapore street map. The Straits Response Bureau name and emblem are fictional. Live voice is enabled when ElevenLabs is configured. The shift also supports scripted practice without provider credentials.

## Getting started

Requires Node.js 22 or later and npm.

```sh
npm ci
npm run dev
```

Open http://localhost:3000 and select **Start shift**. Answer each call and ask for the location. Select an available unit, then right-click the incident marker to send it or use the on-screen dispatch button. Drag to pan the map and use the mouse wheel or map controls to zoom. On narrow screens, use the bottom controls to switch between the map, calls and units. Run `npm run typecheck` and `npm run build` before submitting changes.

## Live voice setup

1. Enable the **System prompt**, **First message**, and **Voice ID** overrides on the ElevenLabs Conversational Agent. Select PCM 16 kHz or μ-law 8 kHz and include `agent_chat_response_part` among its client events for streaming captions.
2. Add an agent **Client** tool named `record_fact`. Give it a required string parameter named `fact_id`, described as the exact ID of a fact the caller just told the operator. Enable the tool's response so the console can acknowledge whether it recorded the fact.
3. Set `ELEVENLABS_API_KEY` and `ELEVENLABS_AGENT_ID` in `.env.local` on the Next.js server, then restart the game. The key needs access to conversational agents and Scribe speech-to-text.
4. Open the game over localhost or HTTPS. In **Call desk**, select **Speak command**, say “Answer next call”, then select **Send voice command**. The caller speaks over the live connection. Ask “Where exactly are you?” and wait for the location to be confirmed. Say “Dispatch F-06” or “Send an ambulance to the scene”. Use “Hold the call” or “Hang up” to stop the live line.

The voice shift starts at 0.5× so there is time for spoken responses. Each dispatch command sends one available unit. A named unit uses its ID, and a vehicle type selects the nearest available match. Audio is sent to ElevenLabs. The console displays both sides of the conversation and keeps the transcript only for the current shift. Use the Next.js server for this mode. Caller Lab remains available separately for comparing ElevenLabs and InWorld voices.

While the caller is speaking, the microphone is protected from playback echo and background noise. Select **Interrupt caller** to open the microphone and speak over the caller deliberately.

## Stack

Next.js, React and TypeScript. A TypeScript simulation and React reducer run the shift in the browser. MapLibre GL JS renders a bundled [Singapore road map](public/map/NOTICE.md) with a custom night style. The map and dispatch paths load from the app, with no external map or routing requests during play. Vehicles follow the bundled road paths using the simulation's game clock. The first shift requires no database or API credentials.

## Planned deployment

- **Vercel** can use the standard Next.js build with the server-side voice route.
- **ChatGPT Sites** will use a Next.js static export (`out/`) for the first playable build. Enable static export only for the Sites build. If the Sites version later needs AI or voice APIs, it can call a shared HTTPS backend, with provider keys kept server-side.

## Documentation

- [Game design](docs/GAME_DESIGN.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)

## Disclaimer

This independent fictional simulation was created for a hackathon. It is not affiliated with or endorsed by the developers or publishers of 911 Operator, the Singapore Government, SPF or SCDF. It does not connect to emergency services and must not be used for actual emergencies. All callers, incidents and responses are fictional. The unified dispatch centre is a gameplay abstraction, not an official operational model.

No commercial release is planned. Third-party software and map data remain subject to their respective licences.
