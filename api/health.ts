import type { VercelRequest, VercelResponse } from '@vercel/node';

export default function handler(req: VercelRequest, res: VercelResponse) {
  // Only allow GET; other methods get 405.
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }
  const payload = {
    status: 'ok' as const,
    service: 'voidline-backend' as const,
    timestamp: new Date().toISOString(),
  };
  res.status(200).json(payload);
}
