/**
 * Hybrid Neural TTS Endpoint for Or-Lura (/api/tts)
 * Priority:
 *   1. OpenAI TTS (OPENAI_API_KEY) — natural Chinese & English ("sage" voice, mp3)
 *   2. ElevenLabs TTS (ELEVENLABS_API_KEY) — natural Chinese & English (eleven_multilingual_v2, mp3)
 *   3. Groq Orpheus TTS (reuses existing Lura_API_KEY) — ENGLISH ONLY (canopylabs/orpheus-v1-english, wav, <=200 chars)
 *   4. Otherwise returns 501 so the client cleanly falls back to browser speechSynthesis.
 */
function clipForOrpheus(text, maxLen = 195) {
  if (text.length <= maxLen) return text;
  const slice = text.slice(0, maxLen);
  const lastStop = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('? '), slice.lastIndexOf('! '));
  return (lastStop > 40 ? slice.slice(0, lastStop + 1) : slice).trim();
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const body = req.body || {};
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, 1200) : '';
  const lang = body.lang === 'en' ? 'en' : 'zh';
  const requestedVoice = typeof body.voice === 'string' ? body.voice.trim() : '';
  if (!text) return res.status(400).json({ error: 'Missing text' });

  // 1. OpenAI TTS (Best for both Chinese & English)
  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    try {
      const voice = requestedVoice || 'sage';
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
        console.error('openai tts', r.status);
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

  // 2. ElevenLabs TTS (Best alternative for both Chinese & English)
  const elKey = process.env.ELEVENLABS_API_KEY;
  if (elKey) {
    try {
      const voiceId = process.env.ELEVENLABS_VOICE_ID || 'EXAVITQu4vr4xnSDxMaL'; // Sarah (soft, warm, young female)
      const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'xi-api-key': elKey
        },
        body: JSON.stringify({
          text,
          model_id: 'eleven_multilingual_v2',
          voice_settings: { stability: 0.38, similarity_boost: 0.78, style: 0.35, use_speaker_boost: true }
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

  // 3. Groq Orpheus TTS (Reuses existing Lura_API_KEY — English only, <=200 chars/request)
  const groqKey = process.env.Lura_API_KEY;
  if (lang === 'en' && groqKey) {
    try {
      const r = await fetch('https://api.groq.com/openai/v1/audio/speech', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + groqKey
        },
        body: JSON.stringify({
          model: 'canopylabs/orpheus-v1-english',
          voice: 'troy',
          input: clipForOrpheus(text, 195),
          response_format: 'wav'
        })
      });
      if (!r.ok) {
        const errText = await r.text();
        console.error('groq tts', r.status, errText.slice(0, 200));
        return res.status(501).json({ fallback: 'browser', error: 'Groq TTS unavailable' });
      }
      const buf = Buffer.from(await r.arrayBuffer());
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send(buf);
    } catch (e) {
      console.error('groq tts exception', e);
      return res.status(501).json({ fallback: 'browser', error: 'Groq TTS failed' });
    }
  }

  return res.status(501).json({ fallback: 'browser', error: 'No Chinese cloud TTS key configured' });
};
