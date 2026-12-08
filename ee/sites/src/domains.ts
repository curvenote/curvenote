/** A bare hostname such as `lab.example.org`: no scheme, port, path or trailing dot. */
export function isValidDomain(hostname: string): boolean {
  // Domain validation regex
  const domainRegex = /^([a-zA-Z0-9][a-zA-Z0-9-]{0,61}[a-zA-Z0-9]\.)+[a-zA-Z]{2,}$/;
  return domainRegex.test(hostname);
}
