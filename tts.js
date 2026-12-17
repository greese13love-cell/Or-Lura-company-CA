/**
 * Neural TTS Endpoint for Or-Lura (/api/tts)
 * Supports:
 *   1. OpenAI TTS (set OPENAI_API_KEY in Vercel env) — default voice: "sage" (gentle, warm, multilingual)
 *   2. ElevenLabs TTS (set ELEVENLABS_API_KEY in Vercel env, optional ELEVENLABS_VOICE_ID)
 * If neither key is set, returns 501 so the client cleanly falls back to browser speechSynthesis.
 */
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const body = req.body || {};
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, 1200) : '';
  const lang = body.lang === 'en' ? 'en' : 'zh';
  const requestedVoice = typeof body.voice === 'string' ? body.voice.trim() : '';
  if (!text) return res.status(400).json({ error: 'Missing text' });

  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    try {
      const voice = requestedVoice || (lang === 'zh' ? 'sage' : 'sage');
      const r = await fetch('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + openaiKey
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini-tts',
          voice,
          input: text,
          instructions: lang === 'zh'
            ? 'Speak in a gentle, warm, calm, slightly wistful young female voice with natural pauses and conversational rhythm. Never sound robotic or overly upbeat.'
            : 'Speak in a soft, calm, warm, slightly wistful voice with natural pauses and relaxed conversational cadence. Never sound like an announcer.',
          response_format: 'mp3'
        })
      });
      if (!r.ok) {
        const errText = await r.text();
        console.error('openai tts', r.status, errText.slice(0, 200));
        return res.status(502).json({ error: 'OpenAI TTS error' });
      }
      const buf = Buffer.from(await r.arrayBuffer());
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send(buf);
    } catch (e) {
      console.error('openai tts exception', e);
      return res.status(500).json({ error: 'TTS failed' });
    }
  }

  const elKey = process.env.ELEVENLABS_API_KEY;
  if (elKey) {
    try {
      const voiceId = process.env.ELEVENLABS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM'; // Rachel fallback
      const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'xi-api-key': elKey
        },
        body: JSON.stringify({
          text,
          model_id: 'eleven_multilingual_v2',
          voice_settings: { stability: 0.45, similarity_boost: 0.78, style: 0.25 }
        })
      });
      if (!r.ok) {
        console.error('elevenlabs tts', r.status);
        return res.status(502).json({ error: 'ElevenLabs TTS error' });
      }
      const buf = Buffer.from(await r.arrayBuffer());
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send(buf);
    } catch (e) {
      console.error('elevenlabs exception', e);
      return res.status(500).json({ error: 'TTS failed' });
    }
  }

  return res.status(501).json({ fallback: 'browser', error: 'No cloud TTS key configured' });
};
