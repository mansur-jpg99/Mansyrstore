import type { Product } from '../types/store.ts';

const APP_KEYWORD_ALIASES: Array<[RegExp, string]> = [
  [/chatgpt/i, 'openai gpt chatgpt'],
  [/gemini/i, 'google gemini ai'],
  [/ibis\s*paint/i, 'ibispaint ibis paint'],
  [/capcut/i, 'capcut bytedance video'],
  [/canva/i, 'canva desain edu head pro'],
  [/netflix/i, 'netflix film serial'],
  [/youtube/i, 'youtube yt video'],
  [/disney/i, 'disney disney+ hotstar'],
  [/melolo/i, 'melolo drama'],
  [/dramabox/i, 'dramabox drama'],
  [/spotify/i, 'spotify musik'],
  [/zoom/i, 'zoom meeting webinar'],
];

export function matchesProductSearch(
  product: Product,
  categoryName: string,
  rawQuery: string,
): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;

  const durationText = product.durations.map((d) => d.label).join(' ');
  const aliasText = APP_KEYWORD_ALIASES.filter(([re]) => re.test(product.name))
    .map(([, kw]) => kw)
    .join(' ');

  const haystack = [
    product.name,
    categoryName,
    product.packageLabel,
    durationText,
    product.accountType,
    product.shortDesc,
    product.description,
    product.warrantyInfo,
    aliasText,
  ]
    .join(' ')
    .toLowerCase();

  const tokens = q.split(/\s+/).filter(Boolean);
  return tokens.every((tok) => haystack.includes(tok));
}
