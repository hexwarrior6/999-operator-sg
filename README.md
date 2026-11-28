# 999 Operator: Singapore

**An AI-powered emergency dispatch simulation game set in Singapore.**

An independent hackathon project in which players act as emergency dispatchers, receive simulated calls, identify incidents, establish locations and coordinate police, fire and medical units under time and resource constraints.

## Planned gameplay

- Singapore-inspired districts, roads and landmarks.
- Simulated 999 police and 995 fire/medical call queues in a fictional unified control centre.
- Resource dispatch, unit movement, response deadlines and shift scoring.
- AI callers with hidden information, distinct personalities and emotional responses.
- Real-time voice conversations and optional voice dispatch commands.

## Development status

Project scaffold only. Game mechanics, interactive maps and AI voice integration are not yet implemented.

## Getting started

Requires Node.js 22 or later and npm.

```sh
npm install
npm run dev
```

Open http://localhost:3000. Run `npm run typecheck` and `npm run build` before submitting changes.

## Stack

Next.js, React and TypeScript; planned map rendering via Leaflet, state management via Zustand and real-time voice via a provider adapter. No database is required for the first playable version.

## Documentation

- [Game design](docs/GAME_DESIGN.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)

## Disclaimer

This independent fictional simulation was created for a hackathon. It is not affiliated with or endorsed by the developers or publishers of 911 Operator, the Singapore Government, SPF or SCDF. It does not connect to emergency services and must not be used for actual emergencies. All callers, incidents and responses are fictional. The unified dispatch centre is a gameplay abstraction, not an official operational model.

No commercial release is planned. Third-party software and map data remain subject to their respective licences.
