/** Both logs and result artifacts include the origin. Never include bearer URLs. */
export function evalOrigin(input: string): string {
  const invalid = 'Expected an HTTPS origin or a local HTTP origin without credentials, path or query';
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error(invalid);
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error(invalid);
  }
  return url.origin;
}
