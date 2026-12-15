import type { IncomingMessage, ServerResponse } from 'http';
import app from './app.ts';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'https://vercel.local');
      const syntheticSubPath =
        parsed.searchParams.get('__path') ??
        parsed.searchParams.get('...path') ??
        (parsed.pathname === '/api' || parsed.pathname === '/api/[...path]'
          ? parsed.searchParams.get('path')
          : null);

      parsed.searchParams.delete('__path');
      parsed.searchParams.delete('...path');

      if (syntheticSubPath !== null) {
        parsed.searchParams.delete('path');
        const qs = parsed.searchParams.toString();
        const normalizedSub = syntheticSubPath.replace(/^\/+/, '');
        req.url = `/api${normalizedSub ? `/${normalizedSub}` : ''}${qs ? `?${qs}` : ''}`;
      } else {
        const qs = parsed.searchParams.toString();
        const pathname = parsed.pathname.startsWith('/api')
          ? parsed.pathname
          : `/api${parsed.pathname.startsWith('/') ? parsed.pathname : `/${parsed.pathname}`}`;
        req.url = `${pathname}${qs ? `?${qs}` : ''}`;
      }
    } catch {
      // Keep original req.url if parsing fails
    }
  }

  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
