<div align="center">
  <h1>999 Operator: Singapore</h1>
  <p>Answer the call. Find the incident. Send the right unit.</p>
  <p>A voice-first emergency dispatch game set on a street map of Singapore.</p>
  <p><a href="https://999-operator-sg.vercel.app/"><strong>Play in your browser</strong></a> · <a href="https://github.com/hexwarrior6/999-operator-sg/releases/tag/showcase">Introduction video</a> · <a href="#run-locally">Run locally</a></p>
</div>

![The deployed game with an incoming 995 call, the Singapore street map, and the fleet roster](docs/assets/live-voice-desk.png)

## Play a shift

You're on duty at the fictional **Straits Response Bureau**. Police calls come in on 999, fire and medical calls on 995. Ask callers what happened and where to send help. Confirm the location, dispatch an available crew, and watch it follow the road network while the next call comes in.

1. Open the [live game](https://999-operator-sg.vercel.app/) and select **Start shift**. The desktop layout shows the incident desk, map and fleet together.
2. Select **Speak command**, say “Answer next call”, then select **Send voice command**. You can also select **Answer call** on a ringing incident. Allow microphone access when prompted.
3. Ask the caller where they are and what is happening. Once the location is confirmed, say “Dispatch F-06” or “Send an ambulance to the scene”. Each command sends one unit. You can also select a unit and dispatch it from the panel.
4. Follow the units on the map and review the score for each incident at the end of the shift.

The first shift covers a housing-block fire in **Toa Payoh**, a medical call at a station in **Tampines**, and a disturbance at a hawker centre in **Jurong East**. A crew that's already on the road may be unavailable for the next call.

![A confirmed Toa Payoh incident with fire and ambulance route lines and the fleet assignment panel](docs/assets/gameplay-dispatch.png)

*Gameplay captured in a local scripted shift. The hosted build also supports live callers and spoken dispatch commands.*

## Introduction video

[<img src="docs/assets/intro-thumbnail.jpg" width="640" alt="Watch the 999 Operator Singapore introduction">](https://github.com/hexwarrior6/999-operator-sg/releases/tag/showcase)

The three-minute introduction follows all three calls and shows how a spoken instruction becomes a dispatch. It combines a dramatized voice interface with gameplay footage. [Download the MP4 (3:01).](https://github.com/hexwarrior6/999-operator-sg/releases/download/showcase/999-operator-singapore-full-intro.mp4)

## Run locally

Requires Node.js 22 or later and npm.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000/) and select **Start shift**. Scripted training works without provider credentials. Answer calls using the on-screen prompts and dispatch from the fleet panel or by right-clicking a confirmed incident with a unit selected. Drag to pan, scroll to zoom, or use the map controls. On smaller screens, use the bottom controls to switch between the map, calls and units.

<details>
<summary>Configure live voice on your own server</summary>

1. On your ElevenLabs Conversational Agent, enable **System prompt**, **First message**, and **Voice ID** overrides. Use PCM 16 kHz or μ-law 8 kHz for the live audio formats and include the `agent_chat_response_part` client event for streaming captions.
2. Add a **Client** tool named `record_fact` with a required string parameter named `fact_id`. Describe it as the exact ID of a fact the caller has just disclosed, and enable the tool response.
3. Copy [.env.example](.env.example) to `.env.local` and set `ELEVENLABS_API_KEY` and `ELEVENLABS_AGENT_ID`. The key needs access to conversational agents and speech-to-text. Restart the Next.js server and use localhost or HTTPS.
4. During a live call, use **Interrupt caller** when you need to speak while the caller is talking. Say “Hold the call” to put it on hold or “Hang up” to end the line.

Voice mode sends microphone audio to ElevenLabs and keeps the transcript in the console for the current shift. The simulation starts at 0.5× in voice mode to allow time for conversation.

</details>

## Under the hood

Next.js and React host the dispatch desk. A TypeScript simulation tracks what callers have disclosed, which units are available, travel time and scoring. MapLibre renders the bundled street map and vehicle routes. Scripted training runs in the browser, and the Next.js voice endpoint connects the live mode to ElevenLabs.

| Resource | What it covers |
| --- | --- |
| [Game design](docs/GAME_DESIGN.md) | Call scenarios, dispatch rules and scoring |
| [Architecture](docs/ARCHITECTURE.md) | Simulation, interface and provider boundaries |
| [Roadmap](docs/ROADMAP.md) | Prototype milestones |
| [Map attribution](public/map/NOTICE.md) | OpenStreetMap, OpenMapTiles and bundled map data |

This is an independent hackathon project. The bureau, callers and incidents are fictional. The game is unaffiliated with the Singapore emergency services and the 911 Operator series. Use real emergency channels for real incidents.
