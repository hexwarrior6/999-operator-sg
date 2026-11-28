# Caller Lab

A local voice-prototyping playground for fictional emergency-call scenarios. Build caller profiles, shape how a line is delivered, and compare ElevenLabs and InWorld audio.

## Start

Requires Node.js 18 or newer. From this folder, run:

```powershell
npm start
```

Then open [http://127.0.0.1:4173](http://127.0.0.1:4173).

## Connect a provider

Open **Provider settings**, paste the provider key, and load its voice list. Keys are held in page memory only. They are sent from the browser to this local app, then forwarded to the selected provider; they are not written to disk or logged by this app. Reloading the page clears them.

- ElevenLabs: paste the key and choose one of the voices in your account. The provider call uses the selected model and its current text-to-speech endpoint.
- InWorld: paste the full Base64 credential copied from Inworld Portal (do not encode it again). The app sends it with Basic authentication and selects an Inworld TTS-2 model.

Profiles are saved locally in this browser. Generated audio and provider keys are not saved.

## What profile controls mean

Emotion, panic, volume, fluency, clear thinking, pace, and accent shape a short ElevenLabs v3/v4 delivery cue. The caller’s pace maps to InWorld speaking rate and to ElevenLabs speed on v4, Flash v2.5, and Multilingual v2. Loudness also changes playback volume in the browser because provider loudness controls are not consistent. Use a voice and a script in the chosen language for the best comparison.

## Voice tools

The ElevenLabs controls now start with steadier settings (stability 55%, style 0) to reduce erratic takes. The long direction note is no longer sent as speech text. Eleven v3 and v4 receive a short profile cue and can use inline cues such as [crying] in the script; older ElevenLabs models have those cues removed so they are not read aloud.

**Random caller** creates a new adult caller profile with a tagged emotional line. **Background voice** creates a second ElevenLabs voice track at a separate playback level. Generate the main ElevenLabs voice and background voice, then choose **Play both tracks** to hear them together. The two tracks remain separate audio players.

## Live caller conversation

Live practice uses the ElevenLabs Conversational AI WebSocket. To enable it:

1. Create an ElevenLabs Conversational Agent configured to roleplay a fictional caller.
2. In that agent’s Security settings, allow **System prompt** and **First message** overrides. Also allow **Voice ID** if you want live calls to use the voice selected in Caller Lab.
3. Paste the same ElevenLabs API key used for voice generation and enter the agent’s ID in Provider settings.
4. Start Caller Lab at localhost, allow microphone access, and choose **Start live conversation**.

The API key stays on the local server. The browser receives a temporary signed connection URL. Live sessions use the active caller profile and its line as the agent’s opening turn. See [ElevenLabs WebSocket docs](https://elevenlabs.io/docs/eleven-agents/libraries/web-sockets) and [override setup](https://elevenlabs.io/docs/eleven-agents/customization/personalization/overrides).

This remains a local voice-prototyping tool rather than a production phone or emergency-call system.
