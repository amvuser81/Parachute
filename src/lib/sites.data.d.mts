export interface SiteSpecData {
  id: string;
  name: string;
  aliases: string[];
  url: string;
  searchUrl?: (query: string) => string;
  circleResults?: boolean;
}

export declare const SITE_SPECS: SiteSpecData[];
