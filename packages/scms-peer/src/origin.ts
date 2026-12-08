const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);
const IPV4 = /^\d+\.\d+\.\d+\.\d+$/;

function isLocal(url: URL): boolean {
  return LOCAL_HOSTS.has(url.hostname);
}

function isLocalName(url: URL): boolean {
  const name = url.hostname.replace(/\.$/, '');
  return name === 'localhost' || name.endsWith('.localhost');
}

function isIpAddress(url: URL): boolean {
  return url.hostname.startsWith('[') || IPV4.test(url.hostname);
}

export function isSecureOrLocal(url: URL): boolean {
  return url.protocol === 'https:' || (url.protocol === 'http:' && isLocal(url));
}

export function hasCredentials(url: URL): boolean {
  return Boolean(url.username || url.password);
}

export function hostRefusal(url: URL, self: URL): string | null {
  if (isLocal(self)) {
    return null;
  }
  if (isLocal(url) || isLocalName(url)) {
    return 'localhost is a peer only for an SCMS that runs on localhost';
  }
  if (isIpAddress(url)) {
    return 'a deployed SCMS takes a domain name, not an IP address';
  }
  return null;
}

function refusal(url: URL, self: URL): string | null {
  const host = hostRefusal(url, self);
  if (host) {
    return host;
  }
  if (!isSecureOrLocal(url)) {
    return 'only https, or http on localhost or 127.0.0.1';
  }
  if (hasCredentials(url)) {
    return 'it has a username or password';
  }
  if (url.pathname !== '/') {
    return 'it has a path';
  }
  if (url.search || url.href.includes('?')) {
    return 'it has a query';
  }
  if (url.hash || url.href.includes('#')) {
    return 'it has a fragment';
  }
  return null;
}

export function parsePeerOrigin(input: string, selfOrigin: string): string {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error(`${input} is not a peer origin: not a URL`);
  }
  const reason = refusal(url, new URL(selfOrigin));
  if (reason) {
    throw new Error(`${input} is not a peer origin: ${reason}`);
  }
  return url.origin;
}
