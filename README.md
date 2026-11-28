# 999 Operator: Singapore

**A real-time emergency dispatch simulation game set in Singapore.**

An independent hackathon project in which players act as emergency dispatchers, receive simulated calls, identify incidents, establish locations and coordinate police, fire and medical units under time and resource constraints.

## Gameplay

- Singapore-inspired districts, roads and landmarks.
- Simulated 999 police and 995 fire/medical call queues in a fictional unified control centre.
- Resource dispatch, unit movement, response deadlines and shift scoring.
- Scripted callers reveal details in response to the operator’s questions.

## Development status

The first playable shift includes three fictional incidents on an interactive Singapore street map. The Straits Response Bureau name and emblem are fictional. AI callers and live voice are planned for later milestones.

## Getting started

Requires Node.js 22 or later and npm.

```sh
npm ci
npm run dev
```

Open http://localhost:3000 and select **Start shift**. Answer each call and ask for the location. Select an available unit, then right-click the incident marker to send it or use the on-screen dispatch button. Drag to pan the map and use the mouse wheel or map controls to zoom. On narrow screens, use the bottom controls to switch between the map, calls and units. Run `npm run typecheck` and `npm run build` before submitting changes.

## Stack

Next.js, React and TypeScript. A TypeScript simulation and React reducer run the shift in the browser. MapLibre GL JS renders a bundled [Singapore road map](public/map/NOTICE.md) with a custom night style. The map and dispatch paths load from the app, with no external map or routing requests during play. Vehicles follow the bundled road paths using the simulation's game clock. The first shift requires no database or API credentials.

## Planned deployment

- **Vercel** will use the standard Next.js build, including server-side API routes if AI or voice features are added.
- **ChatGPT Sites** will use a Next.js static export (`out/`) for the first playable build. Enable static export only for the Sites build. If the Sites version later needs AI or voice APIs, it can call a shared HTTPS backend, with provider keys kept server-side.

## Documentation

- [Game design](docs/GAME_DESIGN.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)

## Disclaimer

This independent fictional simulation was created for a hackathon. It is not affiliated with or endorsed by the developers or publishers of 911 Operator, the Singapore Government, SPF or SCDF. It does not connect to emergency services and must not be used for actual emergencies. All callers, incidents and responses are fictional. The unified dispatch centre is a gameplay abstraction, not an official operational model.

No commercial release is planned. Third-party software and map data remain subject to their respective licences.
