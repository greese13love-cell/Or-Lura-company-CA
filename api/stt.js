/**
 * Multilingual Speech-to-Text Endpoint for Or-Lura (/api/stt)
 * Reuses existing Groq Lura_API_KEY with whisper-large-v3-turbo
 * Automatically detects & transcribes Chinese, English, and mixed speech.
 * Accepts JSON: { audioBase64: string, mimeType?: string }
 */
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const key = process.env.Lura_API_KEY;
  if (!key) {
    return res.status(500).json({ error: 'Lura_API_KEY is not set' });
  }
  const body = req.body || {};
  const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64 : '';
  const mimeType = typeof body.mimeType === 'string' && body.mimeType ? body.mimeType : 'audio/webm';
  if (!audioBase64) {
    return res.status(400).json({ error: 'Missing audioBase64' });
  }

  try {
    const buffer = Buffer.from(audioBase64, 'base64');
    if (buffer.length < 200) {
      return res.status(400).json({ error: 'Audio too short' });
    }
    const ext = mimeType.includes('mp4') ? 'm4a'
      : mimeType.includes('ogg') ? 'ogg'
      : mimeType.includes('wav') ? 'wav'
      : 'webm';

    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mimeType }), `speech.${ext}`);
    form.append('model', 'whisper-large-v3-turbo');
    form.append('response_format', 'json');
    form.append('temperature', '0');

    const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key },
      body: form
    });
    const d = await r.json();
    if (!r.ok) {
      console.error('groq stt', r.status, JSON.stringify(d));
      return res.status(r.status === 429 ? 429 : 502).json({ error: 'Groq STT error', status: r.status });
    }
    return res.status(200).json({ text: (d.text || '').trim() });
  } catch (e) {
    console.error('stt exception', e);
    return res.status(500).json({ error: 'STT failed' });
  }
};
