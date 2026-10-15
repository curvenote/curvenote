type SiteLogos = {
  logo?: string;
  logo_dark?: string;
};

function stringField(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
}

export function siteLogosFromMetadata(metadata: unknown): SiteLogos {
  if (!metadata || typeof metadata !== 'object') {
    return { logo: undefined, logo_dark: undefined };
  }
  const record = metadata as Record<string, unknown>;
  return { logo: stringField(record, 'logo'), logo_dark: stringField(record, 'logo_dark') };
}
