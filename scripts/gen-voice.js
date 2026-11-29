'use strict';
// Generates the narrator clips with ElevenLabs text-to-speech into public/voice/ (+ manifest.json).
// Existing clips are kept, so re-running only pays for new or changed lines. The API key is read from
// ELEVENLABS_API_KEY and is never printed or written anywhere.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const LINES = require('./voice-lines');

const KEY = process.env.ELEVENLABS_API_KEY;
const VOICE = process.env.VOICE_ID || 'pqHfZKP75CvOlQylNhV4'; // "Bill", a premade voice that works on the free plan
const OUT = path.join(__dirname, '..', 'public', 'voice');
fs.mkdirSync(OUT, { recursive: true });
const manifestFile = path.join(OUT, 'manifest.json');
const old = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : { clips: [] };
const prev = new Map(old.clips.map(c => [c.id, c]));

(async () => {
  const clips = []; let spent = 0;
  for (const [event, variants] of Object.entries(LINES)) {
    for (let i = 0; i < variants.length; i++) {
      const id = `${event}-${i + 1}`, text = variants[i], file = `${id}.mp3`, fp = path.join(OUT, file);
      const have = prev.get(id);
      if (have && have.text === text && fs.existsSync(fp)) { clips.push(have); continue; }
      if (!KEY) { console.error('no ELEVENLABS_API_KEY; cannot make', id); continue; }
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=mp3_44100_64`, {
        method: 'POST', headers: { 'xi-api-key': KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, model_id: 'eleven_flash_v2_5', voice_settings: { stability: 0.4, similarity_boost: 0.75, style: 0.45, speed: 1.02 } }),
      });
      if (!res.ok) { console.error('TTS failed for', id, res.status); process.exitCode = 1; continue; }
      const raw = path.join(OUT, id + '.raw.mp3');
      fs.writeFileSync(raw, Buffer.from(await res.arrayBuffer()));
      // trim leading/trailing silence, mono, small file
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-af', 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=stop_periods=-1:stop_duration=0.45:stop_threshold=-40dB:stop_silence=0.22,loudnorm=I=-16:TP=-1.5', '-ac', '1', '-b:a', '56k', fp]);
      fs.unlinkSync(raw);
      const dur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', fp]).toString());
      spent += text.length;
      clips.push({ id, event, text, file, dur: Math.round(dur * 100) / 100 });
      console.log('made', id, dur.toFixed(1) + 's');
    }
  }
  fs.writeFileSync(manifestFile, JSON.stringify({ voice: 'Sheriff Cluck (ElevenLabs premade voice "Bill")', clips }, null, 1));
  console.log('clips:', clips.length, 'characters spent this run:', spent);
})();
