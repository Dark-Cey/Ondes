import React from 'react';

export interface ParsedSafeLink {
  display: string;
  href: string;
  host: string;
  label: string;
  pathPreview: string;
}

const COMMON_TLDS = new Set([
  'com',
  'org',
  'net',
  'io',
  'app',
  'dev',
  'fr',
  'be',
  'ch',
  'ca',
  'cg',
  'cd',
  'cm',
  'ci',
  'sn',
  'ga',
  'bj',
  'tg',
  'ml',
  'bf',
  'ne',
  'mg',
  'co',
  'ai',
  'me',
  'tv',
  'gg',
  'ly',
  'info',
  'edu',
  'gov',
  'store',
  'shop',
  'online',
  'site',
  'tech',
  'cloud',
  'xyz',
  'live',
  'pro',
  'eu',
  'uk',
  'de',
  'es',
  'it',
  'us',
  'biz',
  'link',
  'page',
  'fm',
  'gl',
]);

const URL_CANDIDATE_REGEX =
  /(?:https?:\/\/[^\s<>"'`]+|(?:www\.)?[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+(?::\d{2,5})?(?:\/[^\s<>"'`]*)?(?:\?[^\s<>"'`]*)?(?:#[^\s<>"'`]*)?)/gi;

function trimTrailingPunctuation(candidate: string): string {
  let clean = candidate;
  while (clean.length > 0) {
    if (/[.,;:!?'"»\]}…]$/.test(clean)) {
      clean = clean.slice(0, -1);
      continue;
    }
    if (clean.endsWith(')')) {
      const openCount = (clean.match(/\(/g) ?? []).length;
      const closeCount = (clean.match(/\)/g) ?? []).length;
      if (closeCount > openCount) {
        clean = clean.slice(0, -1);
        continue;
      }
    }
    break;
  }
  return clean;
}

export function describeLinkHost(parsed: URL): { label: string; host: string } {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'apps.microsoft.com' || host.endsWith('.microsoft.com') || host === 'microsoft.com') {
    return { label: 'Microsoft Store', host };
  }
  if (host === 'play.google.com') {
    return { label: 'Google Play', host };
  }
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') {
    return { label: 'YouTube', host };
  }
  if (host === 'tiktok.com' || host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
    return { label: 'TikTok', host };
  }
  if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
    return { label: 'LinkedIn', host };
  }
  if (host === 'github.com' || host.endsWith('.github.com')) {
    return { label: 'GitHub', host };
  }
  if (host === 'instagram.com') {
    return { label: 'Instagram', host };
  }
  if (host === 'x.com' || host === 'twitter.com') {
    return { label: 'X', host };
  }
  if (host === 'wa.me' || host === 'whatsapp.com' || host.endsWith('.whatsapp.com')) {
    return { label: 'WhatsApp', host };
  }
  if (host === 't.me') {
    return { label: 'Telegram', host };
  }
  if (host.includes('ondes')) {
    return { label: 'Ondes', host };
  }
  return { label: host, host };
}

function toSafeHttpUrl(raw: string, prevChar: string): ParsedSafeLink | null {
  if (!raw) return null;
  const hasExplicitScheme = /^https?:\/\//i.test(raw);
  if (!hasExplicitScheme) {
    if (prevChar && /[a-zA-Z0-9_@/.]/.test(prevChar)) {
      return null;
    }
    const hostCandidate = raw.split(/[/:?#]/)[0]?.toLowerCase() ?? '';
    const labels = hostCandidate.split('.');
    if (labels.length < 2) return null;
    const tld = labels[labels.length - 1] ?? '';
    if (/^\d+$/.test(tld)) return null;
    if (!hostCandidate.startsWith('www.') && !COMMON_TLDS.has(tld)) {
      return null;
    }
    if (labels.some((l) => !l || l.length > 63)) return null;
  }

  const normalized = hasExplicitScheme ? raw : `https://${raw}`;
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  if (!parsed.hostname || !parsed.hostname.includes('.')) {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }

  const { label, host } = describeLinkHost(parsed);
  const pathRaw = `${parsed.pathname === '/' ? '' : parsed.pathname}${parsed.search}`;
  const pathPreview = pathRaw.length > 48 ? `${pathRaw.slice(0, 45)}…` : pathRaw;

  return {
    display: raw,
    href: parsed.toString(),
    host,
    label,
    pathPreview,
  };
}

export function tokenizeTextWithLinks(text: string): Array<
  | { type: 'text'; value: string }
  | { type: 'link'; link: ParsedSafeLink }
> {
  if (!text) return [];
  const tokens: Array<
    { type: 'text'; value: string } | { type: 'link'; link: ParsedSafeLink }
  > = [];
  const regex = new RegExp(URL_CANDIDATE_REGEX.source, 'gi');
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const rawMatch = match[0];
    const startIdx = match.index;
    const prevChar = startIdx > 0 ? text[startIdx - 1] : '';
    const trimmed = trimTrailingPunctuation(rawMatch);
    const parsed = toSafeHttpUrl(trimmed, prevChar);

    if (!parsed) {
      continue;
    }

    if (startIdx > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, startIdx) });
    }
    tokens.push({ type: 'link', link: parsed });
    lastIndex = startIdx + trimmed.length;
    regex.lastIndex = lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return tokens;
}

export function extractSafeLinks(text: string, maxLinks = 2): ParsedSafeLink[] {
  if (!text) return [];
  const seen = new Set<string>();
  const results: ParsedSafeLink[] = [];
  for (const token of tokenizeTextWithLinks(text)) {
    if (token.type !== 'link') continue;
    if (seen.has(token.link.href)) continue;
    seen.add(token.link.href);
    results.push(token.link);
    if (results.length >= maxLinks) break;
  }
  return results;
}

export function highlightSearchMatches(
  text: string,
  searchQuery?: string
): React.ReactNode {
  const clean = (searchQuery ?? '').trim();
  if (!clean) return text;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark
        key={idx}
        className="rounded bg-amber-300 text-slate-950 px-0.5 font-medium"
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export function renderTextWithLinks(
  text: string,
  options?: {
    searchQuery?: string;
    linkClassName?: string;
  }
): React.ReactNode {
  const tokens = tokenizeTextWithLinks(text);
  if (tokens.length === 0) return text;
  const linkClass =
    options?.linkClassName ??
    'underline underline-offset-2 decoration-current/60 hover:decoration-current break-all font-medium';

  return tokens.map((token, idx) => {
    if (token.type === 'text') {
      return (
        <React.Fragment key={idx}>
          {highlightSearchMatches(token.value, options?.searchQuery)}
        </React.Fragment>
      );
    }
    return (
      <a
        key={idx}
        href={token.link.href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className={linkClass}
        title={token.link.href}
      >
        {highlightSearchMatches(token.link.display, options?.searchQuery)}
      </a>
    );
  });
}
