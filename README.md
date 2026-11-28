<div align="center">
  <h1>999 Operator: Live Dispatch</h1>
  <p>Talk to callers in real time. Dispatch crews by voice.</p>
  <p>An emergency dispatch game set on a street map of Singapore.</p>
  <p><a href="https://999-operator-sg.vercel.app/"><strong>Play in your browser</strong></a> · <a href="https://github.com/hexwarrior6/999-operator-sg/releases/tag/showcase">Introduction video</a> · <a href="#run-locally">Run locally</a></p>
</div>

![A Toa Payoh dispatch on the Singapore street map, with floating incident and fleet panels](docs/assets/gameplay-dispatch.png)

*Desktop gameplay captured in a local scripted shift.*

## Play a shift

You're on duty at the fictional **Straits Response Bureau**. Police calls come in on 999, fire and medical calls on 995. Ask callers what happened and where to send help. Confirm the location, dispatch an available crew, and watch it follow the road network while the next call comes in.

1. Open the [live game](https://999-operator-sg.vercel.app/) and select **Start shift**. On smaller screens, tap **Calls** or **Dispatch** to open a panel.
2. Open a ringing incident in the **Call queue** and select **Answer call**. Allow microphone access when prompted. Use **Conversation** and **Notes** to switch views for that incident, or return to the queue to open another call.
3. Say or select a suggested question, or ask in your own words. The **Dispatch radio** shows which location detail is still missing. Ask for the name on a sign and a meeting point. If the caller already mentioned either detail earlier, the desk can use it. Once the point is confirmed, choose a unit to see a sample order. Select **Speak on radio**, say “F-06, respond to Point A, Maple Court east lobby. Bring your fire crew,” then select **Transmit**. Each order sends one unit. You can also use the **Send** button.
4. The marker shows the service needs you have learned. A split fire-and-medical marker means both services are needed. Follow the units on the map and review the score for each incident at the end of the shift.

The radio agent interprets orders in your own words and sends a structured command to the simulation. If it asks where to go, you can reply with just the missing location. Crews also read back the destination and may ask which entrance to use. You can answer over the radio, select **Relay access**, or ask for the crew’s status or ETA.

Starting a radio transmission or sending a unit automatically puts the current caller on hold. Their audio disconnects and their transcript and case notes stay available. Choose **Resume call** when the radio is free, then speak first to continue.

The first shift covers a housing-block fire in **Toa Payoh**, a medical call at a station in **Tampines**, and a disturbance at a hawker centre in **Jurong East**. A crew that's already on the road may be unavailable for the next call.

![The Evening Watch briefing with the 999 and 995 lines and the Start shift button](docs/assets/evening-watch.png)

## Introduction video

[<img src="docs/assets/intro-thumbnail.jpg" width="640" alt="Watch the original 999 Operator introduction">](https://github.com/hexwarrior6/999-operator-sg/releases/tag/showcase)

The original showcase, titled *999 Operator: Singapore*, follows all three calls and shows how a spoken instruction becomes a dispatch. It combines a dramatized voice interface with gameplay footage. [Download the MP4 (3:01).](https://github.com/hexwarrior6/999-operator-sg/releases/download/showcase/999-operator-singapore-full-intro.mp4)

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

The radio opens a separate session using the same ElevenLabs Agent by default. Optionally set `ELEVENLABS_RADIO_AGENT_ID` to use a different Agent with the same prompt, first-message and client-tool support. Keep the tool’s `fact_id` parameter an unrestricted string because the radio session uses it to carry a structured command.

For emotional audio tags, use an Agent or version branch with **Eleven v4 Turbo** and **Expressive mode**, then set `ELEVENLABS_EXPRESSIVE_MODE=true`. Set `ELEVENLABS_CALLER_BRANCH_ID` to try a version branch for incoming calls without changing the radio or default Agent deployment. The app also directs each caller's delivery through wording and pacing when tags are disabled.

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
