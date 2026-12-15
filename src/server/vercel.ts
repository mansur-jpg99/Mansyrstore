import type { IncomingMessage, ServerResponse } from 'http';
import app from './app.ts';

function joinPathParam(values: string[]): string | null {
  if (!values.length) return null;
  const joined = values
    .map((v) => v.trim().replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/');
  return joined;
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'https://vercel.local');
      const fromDoubleUnderscore = parsed.searchParams.has('__path')
        ? joinPathParam(parsed.searchParams.getAll('__path'))
        : null;
      const fromSpreadParam = parsed.searchParams.has('...path')
        ? joinPathParam(parsed.searchParams.getAll('...path'))
        : null;
      const isCatchAllPlaceholder =
        parsed.pathname === '/api' || parsed.pathname === '/api/[...path]';
      const fromPathParam =
        isCatchAllPlaceholder && parsed.searchParams.has('path')
          ? joinPathParam(parsed.searchParams.getAll('path'))
          : null;

      const syntheticSubPath = fromDoubleUnderscore ?? fromSpreadParam ?? fromPathParam;

      parsed.searchParams.delete('__path');
      parsed.searchParams.delete('...path');

      if (syntheticSubPath !== null) {
        parsed.searchParams.delete('path');
        const qs = parsed.searchParams.toString();
        req.url = `/api${syntheticSubPath ? `/${syntheticSubPath}` : ''}${qs ? `?${qs}` : ''}`;
      } else {
        if (isCatchAllPlaceholder && parsed.searchParams.has('path')) {
          parsed.searchParams.delete('path');
        }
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
