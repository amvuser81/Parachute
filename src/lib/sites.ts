/* Well-known websites: aliases, addresses and search pages used by flexible commands.
   The site table lives in sites.data.mjs so tests can read the same list without TypeScript. */

import { SITE_SPECS } from './sites.data.mjs';
import type { SiteSpecData } from './sites.data.mjs';

export type SiteSpec = SiteSpecData;
export { SITE_SPECS };

export function normalizeSiteKey(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bc`\u00b4]/g, "'")
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function findSite(raw: string): SiteSpec | null {
  let key = normalizeSiteKey(raw).replace(/^(?:the|a|an|my)\s+/, '');
  if (!key) return null;
  // Accept a domain form such as youtube.com or www.github.com.
  const bare = key.replace(/^www\s+/, '').replace(/\s+(?:com|org|net|io|tv|co uk)$/, '');
  for (const candidate of Array.from(new Set([key, bare]))) {
    for (const site of SITE_SPECS) {
      if (site.aliases.some((alias) => normalizeSiteKey(alias) === candidate)) return site;
    }
  }
  return null;
}

export function siteSearchUrl(site: SiteSpec, query: string): string | null {
  return site.searchUrl ? site.searchUrl(query.trim()) : null;
}

export function siteAliasWords(): string[] {
  const out: string[] = [];
  for (const site of SITE_SPECS) {
    for (const alias of site.aliases) {
      for (const token of normalizeSiteKey(alias).split(' ')) {
        if (token.length >= 3 && !out.includes(token)) out.push(token);
      }
    }
  }
  return out;
}

/* Complete single-word site names (no fragments such as "tube" or "hub") that
   fuzzy transcript repair may target. Every word here resolves through findSite. */
export function siteRepairWords(): string[] {
  const out: string[] = [];
  for (const site of SITE_SPECS) {
    for (const alias of site.aliases) {
      const key = normalizeSiteKey(alias);
      if (key.length >= 4 && !key.includes(' ') && !out.includes(key)) out.push(key);
    }
  }
  return out;
}
