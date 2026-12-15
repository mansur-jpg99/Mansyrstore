import type { IncomingMessage, ServerResponse } from 'http';
import app from './app.ts';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'https://vercel.local');
      const subPath = parsed.searchParams.get('__path');
      if (subPath !== null) {
        parsed.searchParams.delete('__path');
        const qs = parsed.searchParams.toString();
        const normalizedSub = subPath.replace(/^\/+/, '');
        req.url = `/api${normalizedSub ? `/${normalizedSub}` : ''}${qs ? `?${qs}` : ''}`;
      }
    } catch {
      // Keep original req.url if parsing fails
    }
  }

  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
