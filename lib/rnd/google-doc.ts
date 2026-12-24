import 'server-only';

const docId = /^[A-Za-z0-9_-]{20,200}$/;
const prefix = /^https:\/\/docs\.google\.com\/document\/d\/([A-Za-z0-9_-]{20,200})(?:\/edit)?\/?$/;

export function parseGoogleDocUrl(input: string): { id: string; url: string } | null {
  if (input.length > 2048) return null;
  let url: URL;
  try { url = new URL(input); } catch { return null; }
  if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com' || url.port || url.username || url.password || url.hash) return null;
  const match = prefix.exec(url.origin + url.pathname);
  if (!match || !docId.test(match[1])) return null;
  return { id: match[1], url: `https://docs.google.com/document/d/${match[1]}/edit` };
}
