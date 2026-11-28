const PROFILE_STORAGE = 'caller-lab-profiles-v1';
const ACTIVE_STORAGE = 'caller-lab-active-profile-v1';
const DEFAULT_PROFILES = [
  {
    id: 'maya-tan', name: 'Maya Tan', age: 24, role: 'Friend at the scene', language: 'singlish', accent: 'Singaporean English', emotion: 'anxious',
    panic: 72, volume: 68, fluency: 56, reasoning: 42, pace: 1.1,
    script: "I’m at the north stairwell… I can hear someone calling out, but I can’t see where they are. What should I do?", color: ''
  },
  {
    id: 'uncle-wei', name: 'Mr. Wei', age: 67, role: 'Resident nearby', language: 'mandarin', accent: 'Mandarin Chinese', emotion: 'confused',
    panic: 48, volume: 54, fluency: 61, reasoning: 38, pace: 0.9,
    script: '我在楼下的大厅……我听到有人在叫，可是我不太清楚是从哪里传来的。', color: 'avatar-sand'
  },
  {
    id: 'dev-malhotra', name: 'Dev Malhotra', age: 19, role: 'Person asking for help', language: 'english', accent: 'General American English', emotion: 'afraid',
    panic: 87, volume: 79, fluency: 34, reasoning: 27, pace: 1.3,
    script: 'I— I’m outside the building. There’s smoke near the lobby, and I don’t know if everyone got out.', color: 'avatar-lilac'
  }
];

const emotionNotes = {
  anxious: ['◌', 'Voice may shake under pressure'], afraid: ['◌', 'Breath and words may catch'], panicked: ['⌁', 'Fast, strained, hard to follow'],
  confused: ['?', 'Searching for the right details'], angry: ['!', 'Sharp, tense delivery'], sad: ['◡', 'Soft, uneven delivery'],
  calm: ['≈', 'Measured, working to stay steady'], hopeful: ['✳', 'A little lift through the strain']
};
const emotionalScripts = [
  '[sad] I trusted you with everything. [sniff] [voice breaking] Every secret. Every fear. [crying] And you used it against me. [sobbing] How could you do that to me?',
  '[afraid] Don’t leave me here. [breathing shakily] I heard the door, but I can’t see anyone. Can you stay with me?',
  '[angry] You said you were going to stay. [voice breaking] Why would you just leave when I needed you?',
  '[panicked] I can’t think straight. [gasps] Please tell me what you need me to do, one thing at a time.',
  '[crying] I keep trying to explain, but the words won’t come out. [sniff] Can you give me a moment?'
];
const byId = id => document.getElementById(id);
const state = {
  profiles: [], activeId: null, keys: { elevenlabs: '', inworld: '' }, voices: { elevenlabs: [], inworld: [] },
  audioUrls: {}, toastTimer: null,
  live: { socket: null, stream: null, context: null, source: null, processor: null, playbackAt: 0, outputFormat: 'pcm_16000', inputFormat: 'pcm_16000', responseNodes: [], cancelled: false }
};

function uid() {
  return globalThis.crypto?.randomUUID?.() || `caller-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function loadProfiles() {
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE_STORAGE) || 'null');
    if (Array.isArray(saved) && saved.length) return saved;
  } catch { /* Use the starter callers if local storage is unavailable. */ }
  return structuredClone(DEFAULT_PROFILES);
}

state.profiles = loadProfiles();
try {
  const wanted = localStorage.getItem(ACTIVE_STORAGE);
  state.activeId = state.profiles.some(profile => profile.id === wanted) ? wanted : state.profiles[0].id;
} catch {
  state.activeId = state.profiles[0].id;
}

function activeProfile() {
  return state.profiles.find(profile => profile.id === state.activeId) || state.profiles[0];
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}

function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase() || '?';
}

function renderProfileList() {
  const list = byId('profileList');
  list.innerHTML = state.profiles.map(profile => `
    <button class="profile-card ${profile.id === state.activeId ? 'selected' : ''}" data-profile="${escapeHtml(profile.id)}" aria-pressed="${profile.id === state.activeId}">
      <span class="caller-avatar ${escapeHtml(profile.color || '')}">${escapeHtml(initials(profile.name))}</span>
      <span class="profile-info"><span class="profile-name">${escapeHtml(profile.name || 'New caller')}</span><span class="profile-traits">${escapeHtml(profile.age || '—')} yrs <span>·</span> ${escapeHtml(profile.emotion || 'anxious')} <span>·</span> ${escapeHtml(languageLabel(profile.language))}</span></span>
      <span class="profile-indicator"></span>
    </button>`).join('');
  list.querySelectorAll('[data-profile]').forEach(button => button.addEventListener('click', () => selectProfile(button.dataset.profile)));
}

function languageLabel(language) {
  return ({ english: 'English', singlish: 'Singlish', mandarin: 'Mandarin', 'code-switch': 'Code-switch' })[language] || 'English';
}

function saveProfiles() {
  byId('savedLabel').textContent = 'Saving…';
  try {
    localStorage.setItem(PROFILE_STORAGE, JSON.stringify(state.profiles));
    localStorage.setItem(ACTIVE_STORAGE, state.activeId);
    byId('savedLabel').textContent = 'All changes saved';
  } catch {
    byId('savedLabel').textContent = 'Browser storage is full';
  }
}

function setFieldValues(profile) {
  byId('callerName').value = profile.name || '';
  byId('callerAge').value = profile.age ?? '';
  byId('callerRole').value = profile.role || '';
  byId('callerLanguage').value = profile.language || 'english';
  byId('callerAccent').value = profile.accent || 'General American English';
  byId('callerEmotion').value = profile.emotion || 'anxious';
  byId('panicLevel').value = profile.panic ?? 50;
  byId('volumeLevel').value = profile.volume ?? 50;
  byId('fluencyLevel').value = profile.fluency ?? 70;
  byId('reasoningLevel').value = profile.reasoning ?? 60;
  byId('scriptText').value = profile.script || '';
  profile.pace = Number(profile.pace || 1);
  updateRangePresentation();
  updateDirectionPreview();
}

function selectProfile(id) {
  if (!state.profiles.some(profile => profile.id === id)) return;
  state.activeId = id;
  renderProfileList();
  setFieldValues(activeProfile());
  saveProfiles();
}

function updateProfileFromForm(field, value) {
  const profile = activeProfile();
  profile[field] = value;
  if (field === 'name') renderProfileList();
  else renderProfileList();
  updateDirectionPreview();
  saveProfiles();
}

function updateRangePresentation() {
  for (const [id, outputId] of [['panicLevel', 'panicOutput'], ['volumeLevel', 'volumeOutput'], ['fluencyLevel', 'fluencyOutput'], ['reasoningLevel', 'reasoningOutput']]) {
    const input = byId(id);
    const value = Number(input.value);
    byId(outputId).value = String(value);
    byId(outputId).textContent = String(value);
    input.style.setProperty('--fill', `${value}%`);
  }
  for (const [id, outputId] of [['stability', 'stabilityOutput'], ['style', 'styleOutput']]) {
    const input = byId(id);
    const value = Number(input.value);
    byId(outputId).value = String(value);
    byId(outputId).textContent = String(value);
    input.style.setProperty('--fill', `${value}%`);
  }
  const backgroundVolume = byId('backgroundVolume');
  byId('backgroundVolumeOutput').value = backgroundVolume.value;
  byId('backgroundVolumeOutput').textContent = backgroundVolume.value;
  backgroundVolume.style.setProperty('--fill', backgroundVolume.value + '%');
  const pace = activeProfile()?.pace ?? 1;
  byId('paceOutput').textContent = `${Number(pace).toFixed(1)}×`;
  byId('inworldSpeedOutput').textContent = `${Number(pace).toFixed(1)}×`;
  const emotion = activeProfile()?.emotion || 'anxious';
  const [icon, note] = emotionNotes[emotion] || emotionNotes.anxious;
  byId('emotionNote').innerHTML = `<span class="emotion-icon">${escapeHtml(icon)}</span><span>${escapeHtml(note)}</span>`;
  byId('characterCount').textContent = `${byId('scriptText').value.length.toLocaleString()} / 1,800`;
}

function emotionalDirection(profile) {
  const panicWord = profile.panic > 78 ? 'high, overwhelming panic' : profile.panic > 52 ? 'noticeable panic' : profile.panic > 25 ? 'some nervousness' : 'low panic';
  const volumeWord = profile.volume > 77 ? 'raised volume' : profile.volume > 53 ? 'slightly raised volume' : profile.volume < 27 ? 'quiet volume' : 'conversational volume';
  const fluencyWord = profile.fluency < 28 ? 'fragmented, halting speech' : profile.fluency < 56 ? 'some hesitation and broken phrasing' : profile.fluency > 82 ? 'clear, fluent phrasing' : 'slightly uneven phrasing';
  const reasoningWord = profile.reasoning < 28 ? 'struggling to organize thoughts' : profile.reasoning < 52 ? 'a little disoriented' : profile.reasoning > 78 ? 'focused and coherent' : 'trying to stay focused';
  const ageWord = Number(profile.age) < 25 ? 'young adult' : Number(profile.age) > 64 ? 'older adult' : 'adult';
  return `${ageWord} caller, ${profile.accent || 'natural accent'}, ${profile.emotion || 'anxious'}, ${panicWord}, ${volumeWord}, ${fluencyWord}, ${reasoningWord}, speaking at ${Number(profile.pace || 1).toFixed(1)} times normal pace`;
}

function updateDirectionPreview() {
  const profile = activeProfile();
  if (!profile) return;
  const direction = emotionalDirection(profile);
  byId('directionPreview').textContent = direction.charAt(0).toUpperCase() + direction.slice(1);
}

function updateProviderSummary() {
  const ready = ['elevenlabs', 'inworld'].filter(provider => state.keys[provider]).length;
  byId('keyState').textContent = `${ready} / 2`;
  const status = byId('providerStatus');
  status.classList.toggle('connected', ready > 0);
  status.innerHTML = `<span class="tiny-dot"></span><span>${ready === 0 ? 'Providers not connected' : `${ready} provider${ready === 1 ? '' : 's'} connected`}</span>`;
  for (const [provider, prefix] of [['elevenlabs', 'eleven'], ['inworld', 'inworld']]) {
    const badge = byId(`${prefix}Badge`);
    const connection = byId(`${prefix}Connection`);
    const connected = Boolean(state.keys[provider]);
    badge.textContent = connected ? 'READY' : 'SETUP';
    badge.classList.toggle('ready', connected);
    connection.textContent = connected ? `${state.voices[provider].length} voices loaded` : 'Not connected';
    connection.classList.toggle('connected', connected);
  }
}

function setVoiceOptions(provider, voices) {
  const select = byId(provider === 'elevenlabs' ? 'elevenVoice' : 'inworldVoice');
  const old = select.value;
  select.innerHTML = '<option value="">Choose a voice</option>' + voices.map(voice => {
    const description = [voice.labels?.language, voice.labels?.gender, voice.labels?.age].filter(Boolean).join(' · ');
    return `<option value="${escapeHtml(voice.id)}" title="${escapeHtml(description || voice.labels?.description || voice.name)}">${escapeHtml(voice.name)}${description ? ` · ${escapeHtml(description)}` : ''}</option>`;
  }).join('');
  if (voices.some(voice => voice.id === old)) select.value = old;
  else if (voices.length) select.selectedIndex = 1;
  if (provider === 'elevenlabs') {
    const background = byId('backgroundVoice');
    const selectedMain = select.value;
    const oldBackground = background.value;
    background.innerHTML = select.innerHTML;
    if (voices.some(voice => voice.id === oldBackground) && oldBackground !== selectedMain) background.value = oldBackground;
    else if (voices.length > 1) background.selectedIndex = voices[0].id === selectedMain ? 2 : 1;
    else if (voices.length) background.selectedIndex = 1;
  }
}

async function loadVoices(provider, button) {
  const input = byId(provider === 'elevenlabs' ? 'elevenKey' : 'inworldKey');
  const apiKey = input.value.trim();
  const status = byId('dialogMessage');
  if (!apiKey) {
    status.textContent = 'Paste this provider’s key first.';
    input.focus();
    return;
  }
  button.disabled = true;
  button.textContent = 'Loading…';
  status.textContent = 'Checking the key and loading voices…';
  try {
    const response = await fetch('/api/voices', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider, apiKey })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load provider voices.');
    if (!Array.isArray(data.voices) || !data.voices.length) throw new Error('The key worked, but the provider returned no voices. Check access to your voice library.');
    state.keys[provider] = apiKey;
    state.voices[provider] = data.voices;
    setVoiceOptions(provider, data.voices);
    input.value = '';
    updateProviderSummary();
    status.textContent = `${data.voices.length} voices ready.`;
    showToast(`${provider === 'elevenlabs' ? 'ElevenLabs' : 'InWorld'} connected · ${data.voices.length} voices loaded`);
  } catch (error) {
    status.textContent = error.message;
    showToast(error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = 'Load voices';
  }
}

function buildProviderText(provider, profile, text) {
  if (provider === 'elevenlabs') {
    const model = byId('elevenModel').value;
    const supportsAudioTags = ['eleven_v3', 'eleven_v4', 'eleven_v4_turbo'].includes(model);
    if (!supportsAudioTags) return text.replace(/\[[^\]]{1,60}\]\s*/g, '').trim();
    const emotionTags = { anxious: '[nervous]', afraid: '[afraid]', panicked: '[panicked]', confused: '[confused]', angry: '[angry]', sad: '[sad]', calm: '[calm]', hopeful: '[hopeful]' };
    const emotion = (emotionTags[profile.emotion] || '[nervous]').slice(1, -1);
    const urgency = profile.panic > 78 ? 'overwhelmed' : profile.panic > 52 ? 'anxious' : profile.panic > 25 ? 'nervous' : 'composed';
    const loudness = profile.volume > 77 ? 'raised voice' : profile.volume < 27 ? 'quiet voice' : 'conversational volume';
    const fluency = profile.fluency < 28 ? 'fragmented speech' : profile.fluency < 56 ? 'hesitant phrasing' : profile.fluency > 82 ? 'clear phrasing' : 'slightly uneven phrasing';
    const thinking = profile.reasoning < 28 ? 'disoriented' : profile.reasoning > 78 ? 'focused' : 'trying to stay focused';
    const tempo = Number(profile.pace) > 1.15 ? 'speaking quickly' : Number(profile.pace) < 0.9 ? 'speaking slowly' : 'natural speaking pace';
    const cue = [emotion, urgency, loudness, fluency, thinking, tempo, profile.accent || 'natural accent'].join(', ');
    return '[' + cue + '] ' + text;
  }
  const age = Number(profile.age) < 25 ? 'young adult' : Number(profile.age) > 64 ? 'older adult' : 'adult';
  const urgency = profile.panic > 78 ? 'overwhelmed and panicked' : profile.panic > 52 ? 'noticeably anxious' : profile.panic > 25 ? 'a little nervous' : 'mostly composed';
  const loudness = profile.volume > 77 ? 'raised voice' : profile.volume > 53 ? 'slightly raised voice' : profile.volume < 27 ? 'quiet voice' : 'conversational volume';
  const fluency = profile.fluency < 28 ? 'fragmented speech with long pauses' : profile.fluency < 56 ? 'some hesitation and broken phrasing' : profile.fluency > 82 ? 'clear fluent phrasing' : 'slightly uneven phrasing';
  const thinking = profile.reasoning < 28 ? 'struggling to organize thoughts' : profile.reasoning < 52 ? 'a little disoriented' : profile.reasoning > 78 ? 'focused and coherent' : 'trying to stay focused';
  const pace = Number(profile.pace || 1);
  const tempo = pace > 1.15 ? 'speaking quickly' : pace < 0.9 ? 'speaking slowly' : 'speaking at a natural conversational pace';
  const direction = `${age}, ${profile.accent || 'natural accent'}, ${profile.emotion || 'anxious'}, ${urgency}, ${loudness}, ${fluency}, ${thinking}, ${tempo}`;
  if (provider === 'inworld') return `[say ${direction}] ${text}`;
  return `[said as a ${direction}] ${text}`;
}

function decodeAudio(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function setResultMessage(provider, message, error = false) {
  const prefix = provider === 'elevenlabs' ? 'eleven' : 'inworld';
  byId(`${prefix}Result`).innerHTML = `<div class="empty-audio ${error ? 'error-copy' : ''}"><span class="empty-wave">${error ? '!' : '≈'}</span><span>${escapeHtml(message)}</span></div>`;
  updateSceneButton();
}

async function generateOne(provider) {
  const profile = activeProfile();
  const voiceSelect = byId(provider === 'elevenlabs' ? 'elevenVoice' : 'inworldVoice');
  const voiceId = voiceSelect.value;
  if (!state.keys[provider]) {
    setResultMessage(provider, 'Connect this provider in settings to generate a sample.');
    return false;
  }
  if (!voiceId) {
    setResultMessage(provider, 'Choose one of the loaded voices first.');
    showToast(`Choose a ${provider === 'elevenlabs' ? 'ElevenLabs' : 'InWorld'} voice first.`, true);
    return false;
  }
  const sourceText = byId('scriptText').value.trim();
  if (!sourceText) {
    setResultMessage(provider, 'Add a caller line before generating.');
    byId('scriptText').focus();
    return false;
  }
  if (provider === 'inworld' && sourceText.length > 1950) {
    setResultMessage(provider, 'Shorten the line to 1,950 characters for this model.');
    return false;
  }
  const prefix = provider === 'elevenlabs' ? 'eleven' : 'inworld';
  const badge = byId(`${prefix}Badge`);
  const button = document.querySelector(`[data-generate="${provider}"]`);
  badge.textContent = 'GENERATING';
  badge.classList.add('busy');
  if (button) { button.disabled = true; button.innerHTML = '<span>◌</span> Generating…'; }
  setResultMessage(provider, 'Calling the voice model…');
  byId(`${prefix}Meta`).innerHTML = '<span>Working</span><span>Audio will appear here</span>';
  try {
    const model = byId(provider === 'elevenlabs' ? 'elevenModel' : 'inworldModel').value;
    const settings = provider === 'elevenlabs'
      ? { stability: Number(byId('stability').value) / 100, similarity: 0.75, style: Number(byId('style').value) / 100, speed: profile.pace }
      : { ...(profile.language === 'mandarin' ? { language: 'zh-CN' } : {}), speed: Number(profile.pace || 1), deliveryMode: byId('deliveryMode').value };
    const response = await fetch('/api/generate', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider, apiKey: state.keys[provider], voiceId, text: buildProviderText(provider, profile, sourceText), model, settings })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Voice generation failed.');
    if (!data.audio) throw new Error('The provider response did not contain audio.');
    if (state.audioUrls[provider]) URL.revokeObjectURL(state.audioUrls[provider]);
    const audioBlob = new Blob([decodeAudio(data.audio)], { type: data.mimeType || 'audio/mpeg' });
    const audioUrl = URL.createObjectURL(audioBlob);
    state.audioUrls[provider] = audioUrl;
    const audio = document.createElement('audio');
    audio.controls = true;
    audio.preload = 'metadata';
    audio.loop = false;
    audio.playsInline = true;
    audio.src = audioUrl;
    audio.volume = Math.max(0, Math.min(1, Number(profile.volume) / 100));
    byId(`${prefix}Result`).replaceChildren(audio);
    const voice = state.voices[provider].find(item => item.id === voiceId);
    const voiceName = voice?.name || voiceId;
    const seconds = Math.max(0.1, Number(data.elapsedMs || 0) / 1000).toFixed(1);
    byId(`${prefix}Meta`).innerHTML = `<span>${escapeHtml(voiceName)}</span><span>${escapeHtml(String(data.characters ?? sourceText.length))} chars · ${seconds}s</span>`;
    badge.textContent = 'READY';
    badge.classList.remove('busy');
    badge.classList.add('ready');
    updateSceneButton();
    return true;
  } catch (error) {
    setResultMessage(provider, error.message, true);
    byId(`${prefix}Meta`).innerHTML = '<span>Could not generate</span><span>Check the key, model and voice</span>';
    badge.textContent = 'ERROR';
    badge.classList.remove('busy');
    badge.classList.remove('ready');
    showToast(`${provider === 'elevenlabs' ? 'ElevenLabs' : 'InWorld'}: ${error.message}`, true);
    return false;
  } finally {
    if (button) { button.disabled = false; button.innerHTML = '<span>▶</span> Generate voice'; }
  }
}

async function generateComparison() {
  const button = byId('compareButton');
  if (!byId('scriptText').value.trim()) {
    showToast('Add a caller line before generating.', true);
    byId('scriptText').focus();
    return;
  }
  button.disabled = true;
  button.querySelector('span:nth-child(2)').textContent = 'Generating both voices…';
  const results = await Promise.all(['elevenlabs', 'inworld'].map(generateOne));
  button.disabled = false;
  button.querySelector('span:nth-child(2)').textContent = 'Generate comparison';
  if (results.some(Boolean)) showToast('Comparison ready. Listen to each take and adjust the caller profile.');
}

function updateSceneButton() {
  const hasMain = Boolean(byId('elevenResult').querySelector('audio'));
  const hasBackground = Boolean(byId('backgroundResult').querySelector('audio'));
  byId('playSceneButton').disabled = !(hasMain && hasBackground);
}

async function generateBackgroundVoice() {
  const button = byId('backgroundGenerateButton');
  if (!state.keys.elevenlabs) {
    showToast('Connect ElevenLabs in Provider settings to make a background voice.', true);
    byId('settingsDialog').showModal();
    return;
  }
  const voiceId = byId('backgroundVoice').value;
  if (!voiceId) {
    showToast('Load ElevenLabs voices and choose a background voice first.', true);
    return;
  }
  const sourceText = byId('backgroundText').value.trim();
  if (!sourceText) {
    byId('backgroundText').focus();
    showToast('Add a short background line first.', true);
    return;
  }
  button.disabled = true;
  button.innerHTML = '<span>◌</span> Generating…';
  byId('backgroundResult').innerHTML = '<div class="empty-audio"><span class="empty-wave">≈</span><span>Creating the background voice…</span></div>';
  updateSceneButton();
  try {
    const model = byId('elevenModel').value;
    const supportsAudioTags = ['eleven_v3', 'eleven_v4', 'eleven_v4_turbo'].includes(model);
    const text = supportsAudioTags ? '[distant, muffled voice] ' + sourceText : stripAudioTags(sourceText);
    const response = await fetch('/api/generate', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        provider: 'elevenlabs', apiKey: state.keys.elevenlabs, voiceId, text, model,
        settings: { stability: Math.max(0.5, Number(byId('stability').value) / 100), similarity: 0.75, style: 0, speed: 1 }
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Background voice generation failed.');
    if (!data.audio) throw new Error('The provider response did not contain audio.');
    if (state.audioUrls.background) URL.revokeObjectURL(state.audioUrls.background);
    const audioUrl = URL.createObjectURL(new Blob([decodeAudio(data.audio)], { type: data.mimeType || 'audio/mpeg' }));
    state.audioUrls.background = audioUrl;
    const audio = document.createElement('audio');
    audio.controls = true;
    audio.preload = 'metadata';
    audio.loop = false;
    audio.playsInline = true;
    audio.src = audioUrl;
    audio.volume = Number(byId('backgroundVolume').value) / 100;
    byId('backgroundResult').replaceChildren(audio);
    updateSceneButton();
    showToast('Background voice ready. Generate a caller voice, then play both tracks together.');
  } catch (error) {
    byId('backgroundResult').innerHTML = '<div class="empty-audio error-copy"><span class="empty-wave">!</span><span>' + escapeHtml(error.message) + '</span></div>';
    showToast('ElevenLabs: ' + error.message, true);
  } finally {
    button.disabled = false;
    button.innerHTML = '<span>▶</span> Generate background voice';
  }
}

async function playSceneTogether() {
  const main = byId('elevenResult').querySelector('audio');
  const background = byId('backgroundResult').querySelector('audio');
  if (!main || !background) {
    showToast('Generate both the main voice and background voice first.', true);
    return;
  }
  main.pause();
  background.pause();
  main.currentTime = 0;
  background.currentTime = 0;
  background.volume = Number(byId('backgroundVolume').value) / 100;
  try {
    await Promise.all([main.play(), background.play()]);
  } catch {
    showToast('Your browser blocked playback. Press play on each track to start the scene.', true);
  }
}

function showToast(message, error = false) {
  const toast = byId('toast');
  toast.textContent = message;
  toast.classList.toggle('error', error);
  toast.classList.add('show');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => toast.classList.remove('show'), 3600);
}

function bytesToBase64(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 8192, bytes.length)));
  }
  return btoa(binary);
}

function resampleMono(input, sourceRate, targetRate) {
  if (sourceRate === targetRate) return input;
  const outputLength = Math.max(1, Math.round(input.length * targetRate / sourceRate));
  const output = new Float32Array(outputLength);
  const ratio = sourceRate / targetRate;
  for (let index = 0; index < outputLength; index += 1) {
    const position = index * ratio;
    const left = Math.floor(position);
    const right = Math.min(left + 1, input.length - 1);
    const fraction = position - left;
    output[index] = input[left] * (1 - fraction) + input[right] * fraction;
  }
  return output;
}

function encodeUlawSample(sample) {
  let value = Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
  const sign = value < 0 ? 0x80 : 0;
  if (value < 0) value = -value;
  value = Math.min(value, 32635) + 0x84;
  let exponent = 7;
  let mask = 0x4000;
  while (exponent > 0 && (value & mask) === 0) {
    exponent -= 1;
    mask >>= 1;
  }
  const mantissa = (value >> (exponent + 3)) & 0x0f;
  return (~(sign | (exponent << 4) | mantissa)) & 0xff;
}

function encodeInputChunk(input, sourceRate, format) {
  const match = format.match(/_(\d+)$/);
  const targetRate = match ? Number(match[1]) : 16000;
  const samples = resampleMono(input, sourceRate, targetRate);
  if (format.startsWith('ulaw_')) {
    const bytes = new Uint8Array(samples.length);
    for (let index = 0; index < samples.length; index += 1) bytes[index] = encodeUlawSample(samples[index]);
    return bytesToBase64(bytes);
  }
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let index = 0; index < samples.length; index += 1) {
    const sample = Math.max(-1, Math.min(1, samples[index]));
    view.setInt16(index * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return bytesToBase64(bytes);
}

function decodeUlawSample(byte) {
  const value = (~byte) & 0xff;
  const sign = value & 0x80;
  const exponent = (value >> 4) & 0x07;
  const mantissa = value & 0x0f;
  let magnitude = ((mantissa << 3) + 0x84) << exponent;
  magnitude -= 0x84;
  return (sign ? -magnitude : magnitude) / 32768;
}

function decodeConversationAudio(base64, format) {
  const bytes = decodeAudio(base64);
  const rateMatch = format.match(/_(\d+)$/);
  const sampleRate = rateMatch ? Number(rateMatch[1]) : 16000;
  if (format.startsWith('ulaw_')) {
    const samples = new Float32Array(bytes.length);
    for (let index = 0; index < bytes.length; index += 1) samples[index] = decodeUlawSample(bytes[index]);
    return { samples, sampleRate };
  }
  if (!format.startsWith('pcm_')) throw new Error('This agent uses ' + format + ' output. Set its audio output format to PCM 16 kHz or μ-law 8 kHz.');
  const usableLength = bytes.length - (bytes.length % 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, usableLength);
  const samples = new Float32Array(usableLength / 2);
  for (let index = 0; index < samples.length; index += 1) samples[index] = view.getInt16(index * 2, true) / 32768;
  return { samples, sampleRate };
}

function queueConversationAudio(base64) {
  const decoded = decodeConversationAudio(base64, state.live.outputFormat);
  const context = state.live.context;
  if (!context || !decoded.samples.length) return;
  const buffer = context.createBuffer(1, decoded.samples.length, decoded.sampleRate);
  buffer.copyToChannel(decoded.samples, 0);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  const startAt = Math.max(context.currentTime + 0.025, state.live.playbackAt);
  source.start(startAt);
  state.live.playbackAt = startAt + buffer.duration;
  state.live.responseNodes.push(source);
  source.onended = () => {
    state.live.responseNodes = state.live.responseNodes.filter(node => node !== source);
    source.disconnect();
  };
}

function clearConversationAudio() {
  for (const source of state.live.responseNodes) {
    try { source.stop(); } catch { /* The scheduled chunk may already have ended. */ }
    source.disconnect();
  }
  state.live.responseNodes = [];
  state.live.playbackAt = state.live.context?.currentTime || 0;
}

function startMicrophoneStream() {
  const { context, stream, socket, inputFormat } = state.live;
  if (!context || !stream || !socket || state.live.processor) return;
  if (!inputFormat.startsWith('pcm_') && !inputFormat.startsWith('ulaw_')) {
    throw new Error('This agent uses ' + inputFormat + ' input. Set its audio input format to PCM 16 kHz or μ-law 8 kHz.');
  }
  const micSource = context.createMediaStreamSource(stream);
  const processor = context.createScriptProcessor(4096, 1, 1);
  processor.onaudioprocess = event => {
    if (socket.readyState !== WebSocket.OPEN) return;
    const samples = event.inputBuffer.getChannelData(0);
    const audio = encodeInputChunk(samples, context.sampleRate, inputFormat);
    socket.send(JSON.stringify({ user_audio_chunk: audio }));
    event.outputBuffer.getChannelData(0).fill(0);
  };
  micSource.connect(processor);
  processor.connect(context.destination);
  state.live.source = micSource;
  state.live.processor = processor;
}

function setConversationStatus(label, connected = false) {
  const status = byId('conversationStatus');
  status.innerHTML = '<span class="tiny-dot"></span> ' + escapeHtml(label);
  status.classList.toggle('connected', connected);
  byId('startConversationButton').disabled = connected;
  byId('stopConversationButton').disabled = !connected;
}

function appendConversationMessage(speaker, text) {
  const log = byId('conversationLog');
  if (!text || !String(text).trim()) return;
  log.querySelector('.conversation-empty')?.remove();
  const row = document.createElement('p');
  row.className = 'conversation-line ' + (speaker === 'You' ? 'from-user' : 'from-caller');
  const label = document.createElement('strong');
  label.textContent = speaker;
  const message = document.createElement('span');
  message.textContent = String(text).trim();
  row.append(label, message);
  log.append(row);
  log.scrollTop = log.scrollHeight;
}

function stopLiveConversation(showStatus = true) {
  const live = state.live;
  live.cancelled = true;
  const socket = live.socket;
  live.socket = null;
  if (socket && socket.readyState < WebSocket.CLOSING) socket.close();
  if (live.processor) {
    live.processor.onaudioprocess = null;
    live.processor.disconnect();
  }
  if (live.source) live.source.disconnect();
  if (live.stream) live.stream.getTracks().forEach(track => track.stop());
  clearConversationAudio();
  if (live.context && live.context.state !== 'closed') live.context.close().catch(() => {});
  live.stream = null;
  live.context = null;
  live.source = null;
  live.processor = null;
  if (showStatus) setConversationStatus('NOT CONNECTED');
}

async function startLiveConversation() {
  if (!state.keys.elevenlabs) {
    byId('settingsDialog').showModal();
    showToast('Connect ElevenLabs and add an Agent ID in Provider settings first.', true);
    return;
  }
  const agentId = byId('agentId').value.trim();
  if (!agentId) {
    byId('settingsDialog').showModal();
    showToast('Add your ElevenLabs Conversational Agent ID in Provider settings.', true);
    byId('agentId').focus();
    return;
  }
  const button = byId('startConversationButton');
  state.live.cancelled = false;
  button.disabled = true;
  setConversationStatus('CONNECTING', true);
  byId('conversationLog').replaceChildren();
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Use a browser that supports microphone access on localhost or HTTPS.');
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });
    if (state.live.cancelled) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    state.live.stream = stream;
    const signedResponse = await fetch('/api/conversation/signed-url', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: 'elevenlabs', apiKey: state.keys.elevenlabs, agentId })
    });
    const signedData = await signedResponse.json();
    if (!signedResponse.ok) throw new Error(signedData.error || 'Could not authorize the live conversation.');
    if (state.live.cancelled) return;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) throw new Error('This browser does not support live microphone audio.');
    const context = new Context();
    await context.resume();
    const socket = new WebSocket(signedData.signedUrl);
    state.live.stream = stream;
    state.live.context = context;
    state.live.socket = socket;
    state.live.playbackAt = context.currentTime;
    socket.addEventListener('open', () => {
      const profile = activeProfile();
      const voiceId = byId('elevenVoice').value;
      const prompt = [
        'You are roleplaying a fictional caller in a voice-call practice scenario.',
        'The person speaking with you is the responder. Stay in character as the caller and answer naturally in short turns.',
        'Do not claim to contact real emergency services. Do not repeat your previous answer verbatim.',
        'Caller profile: ' + emotionalDirection(profile) + '. Role: ' + (profile.role || 'caller') + '.',
        'Scenario details and opening line: ' + stripAudioTags(profile.script || 'I need someone to listen. Can you hear me?')
      ].join(' ');
      const init = {
        type: 'conversation_initiation_client_data',
        dynamic_variables: {
          caller_name: profile.name || 'Caller',
          caller_role: profile.role || 'Caller',
          caller_profile: emotionalDirection(profile),
          opening_line: stripAudioTags(profile.script || '')
        },
        conversation_config_override: {
          agent: { first_message: stripAudioTags(profile.script || 'Hello? Can you hear me?'), prompt: { prompt } },
          ...(voiceId ? { tts: { voice_id: voiceId } } : {})
        }
      };
      socket.send(JSON.stringify(init));
      setConversationStatus('WAITING FOR AGENT', true);
    });
    socket.addEventListener('message', event => {
      let data;
      try { data = JSON.parse(event.data); } catch { return; }
      if (data.type === 'conversation_initiation_metadata') {
        const metadata = data.conversation_initiation_metadata_event || {};
        state.live.inputFormat = metadata.user_input_audio_format || 'pcm_16000';
        state.live.outputFormat = metadata.agent_output_audio_format || 'pcm_16000';
        try {
          startMicrophoneStream();
          setConversationStatus('LIVE', true);
        } catch (error) {
          showToast(error.message, true);
          stopLiveConversation();
        }
      } else if (data.type === 'user_transcript') {
        appendConversationMessage('You', data.user_transcription_event?.user_transcript);
      } else if (data.type === 'agent_response') {
        appendConversationMessage('Caller', data.agent_response_event?.agent_response);
      } else if (data.type === 'audio' && data.audio_event?.audio_base_64) {
        try {
          queueConversationAudio(data.audio_event.audio_base_64);
        } catch (error) {
          showToast(error.message, true);
          stopLiveConversation();
        }
      } else if (data.type === 'interruption') {
        clearConversationAudio();
      } else if (data.type === 'ping') {
        const ping = data.ping_event || {};
        setTimeout(() => {
          if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'pong', event_id: ping.event_id }));
        }, Math.max(0, Number(ping.ping_ms) || 0));
      } else if (data.type === 'client_error' || data.type === 'error') {
        const detail = data.error || data.message || data.client_error?.message || 'The live agent reported an error.';
        showToast(String(detail), true);
      }
    });
    socket.addEventListener('error', () => {
      showToast('Could not connect to the ElevenLabs live agent. Check the Agent ID and its settings.', true);
    });
    socket.addEventListener('close', () => {
      if (state.live.socket === socket) stopLiveConversation();
    });
  } catch (error) {
    stopLiveConversation();
    showToast(error.message || 'Could not start the live conversation.', true);
  }
}

function stripAudioTags(text) {
  return String(text || '').replace(/\[[^\]]{1,60}\]\s*/g, '').trim();
}

function createRandomProfile() {
  const firstNames = ['Ari', 'Nina', 'Sam', 'Jamie', 'Ravi', 'Leah', 'Noor', 'Dylan', 'Mei', 'Jordan'];
  const lastNames = ['Tan', 'Rahman', 'Lee', 'Patel', 'Wong', 'Lim', 'Morgan', 'Cruz', 'Kaur', 'Reyes'];
  const roles = ['Friend at the scene', 'Neighbour nearby', 'Family member', 'Person asking for help', 'Witness'];
  const accents = ['Singaporean English', 'General American English', 'British English', 'soft Malay-influenced English'];
  const emotions = ['anxious', 'afraid', 'panicked', 'confused', 'angry', 'sad', 'calm', 'hopeful'];
  const choose = items => items[Math.floor(Math.random() * items.length)];
  const script = choose(emotionalScripts);
  const tag = script.match(/^\[([^\]]+)\]/)?.[1] || 'anxious';
  const emotion = emotions.includes(tag) ? tag : tag === 'crying' ? 'sad' : 'anxious';
  const profile = {
    id: uid(), name: choose(firstNames) + ' ' + choose(lastNames), age: 18 + Math.floor(Math.random() * 57),
    role: choose(roles), language: 'english', accent: choose(accents), emotion,
    panic: 30 + Math.floor(Math.random() * 66), volume: 30 + Math.floor(Math.random() * 61),
    fluency: 20 + Math.floor(Math.random() * 71), reasoning: 20 + Math.floor(Math.random() * 71),
    pace: Math.round((0.8 + Math.random() * 0.6) * 10) / 10, script,
    color: choose(['', 'avatar-sand', 'avatar-lilac'])
  };
  state.profiles.unshift(profile);
  state.activeId = profile.id;
  renderProfileList();
  setFieldValues(profile);
  saveProfiles();
  showToast('Random caller and emotional line created.');
}

function createProfile(source = null) {
  const profile = source
    ? { ...structuredClone(source), id: uid(), name: `${source.name || 'Caller'} copy`, color: source.color === 'avatar-sand' ? 'avatar-lilac' : 'avatar-sand' }
    : { id: uid(), name: 'New caller', age: 32, role: 'Caller', language: 'english', accent: 'General American English', emotion: 'anxious', panic: 55, volume: 55, fluency: 65, reasoning: 55, pace: 1, script: '', color: 'avatar-lilac' };
  state.profiles.unshift(profile);
  state.activeId = profile.id;
  renderProfileList();
  setFieldValues(profile);
  saveProfiles();
  showToast(source ? 'Caller profile duplicated.' : 'New caller profile added.');
}

function exportProfile() {
  const profile = activeProfile();
  const blob = new Blob([JSON.stringify(profile, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${String(profile.name || 'caller').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-profile.json`;
  anchor.click();
  URL.revokeObjectURL(url);
  showToast('Caller profile exported as JSON.');
}

function bindProfileFields() {
  const textFields = { callerName: 'name', callerRole: 'role' };
  for (const [id, field] of Object.entries(textFields)) {
    byId(id).addEventListener('input', event => updateProfileFromForm(field, event.currentTarget.value));
  }
  const selects = { callerLanguage: 'language', callerAccent: 'accent', callerEmotion: 'emotion' };
  for (const [id, field] of Object.entries(selects)) {
    byId(id).addEventListener('change', event => {
      updateProfileFromForm(field, event.currentTarget.value);
      updateRangePresentation();
    });
  }
  byId('callerAge').addEventListener('input', event => {
    const value = event.currentTarget.value === '' ? '' : Math.max(8, Math.min(100, Number(event.currentTarget.value)));
    if (value !== '') event.currentTarget.value = value;
    updateProfileFromForm('age', value);
  });
  for (const [id, field] of [['panicLevel', 'panic'], ['volumeLevel', 'volume'], ['fluencyLevel', 'fluency'], ['reasoningLevel', 'reasoning']]) {
    byId(id).addEventListener('input', event => {
      updateProfileFromForm(field, Number(event.currentTarget.value));
      updateRangePresentation();
    });
  }
  byId('scriptText').addEventListener('input', event => {
    updateProfileFromForm('script', event.currentTarget.value);
    updateRangePresentation();
  });
  document.querySelectorAll('.pace-adjust').forEach(button => button.addEventListener('click', () => {
    const profile = activeProfile();
    profile.pace = Math.min(1.4, Math.max(0.7, Math.round((Number(profile.pace || 1) + Number(button.dataset.step)) * 10) / 10));
    updateRangePresentation();
    updateProfileFromForm('pace', profile.pace);
  }));
}

function init() {
  renderProfileList();
  setFieldValues(activeProfile());
  bindProfileFields();
  updateProviderSummary();
  byId('addProfileButton').addEventListener('click', () => createProfile());
  byId('randomProfileButton').addEventListener('click', createRandomProfile);
  byId('duplicateButton').addEventListener('click', () => createProfile(activeProfile()));
  byId('exportButton').addEventListener('click', exportProfile);
  byId('openSettingsButton').addEventListener('click', () => byId('settingsDialog').showModal());
  document.querySelectorAll('[data-load]').forEach(button => button.addEventListener('click', () => loadVoices(button.dataset.load, button)));
  document.querySelectorAll('[data-generate]').forEach(button => button.addEventListener('click', () => generateOne(button.dataset.generate)));
  byId('compareButton').addEventListener('click', generateComparison);
  byId('backgroundGenerateButton').addEventListener('click', generateBackgroundVoice);
  byId('playSceneButton').addEventListener('click', playSceneTogether);
  byId('backgroundVolume').addEventListener('input', () => {
    updateRangePresentation();
    const audio = byId('backgroundResult').querySelector('audio');
    if (audio) audio.volume = Number(byId('backgroundVolume').value) / 100;
  });
  byId('startConversationButton').addEventListener('click', startLiveConversation);
  byId('stopConversationButton').addEventListener('click', () => stopLiveConversation());
  setConversationStatus('NOT CONNECTED');
  for (const id of ['stability', 'style']) byId(id).addEventListener('input', updateRangePresentation);
  byId('sampleButton').addEventListener('click', () => {
    const profile = activeProfile();
    const samples = {
      english: 'I’m outside the main entrance… I can see the sign, but I’m not sure which way to go. Can you stay with me?',
      singlish: 'I’m at the north stairwell… I can hear someone calling out, but I can’t see where they are. What should I do?',
      mandarin: '我在楼下的大厅……我听到有人在叫，可是我不太清楚是从哪里传来的。',
      'code-switch': 'I’m near the lift lobby… 我听到有人在喊，可是我看不到他在哪里。Can you tell me what to do?'
    };
    byId('scriptText').value = samples[profile.language] || samples.english;
    updateProfileFromForm('script', byId('scriptText').value);
    updateRangePresentation();
  });
  byId('settingsDialog').addEventListener('click', event => {
    if (event.target === byId('settingsDialog')) byId('settingsDialog').close();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !byId('settingsDialog').open && !['INPUT', 'SELECT', 'BUTTON', 'TEXTAREA'].includes(event.target.tagName)) {
      event.preventDefault();
      generateComparison();
    }
  });
}

init();
