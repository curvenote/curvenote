import { describe, expect, test } from 'bun:test';
import { parsePeerOrigin } from '../src/origin.js';

const LOCAL_SCMS = 'http://localhost:3031';
const DEPLOYED_SCMS = 'https://scms.example';

describe('parsePeerOrigin', () => {
  test('normalizes an https origin', () => {
    expect(parsePeerOrigin('https://Receiver.example/', DEPLOYED_SCMS)).toBe(
      'https://receiver.example',
    );
    expect(parsePeerOrigin('https://receiver.example:8443', DEPLOYED_SCMS)).toBe(
      'https://receiver.example:8443',
    );
  });

  test('an SCMS on localhost allows http on localhost and 127.0.0.1', () => {
    expect(parsePeerOrigin('http://localhost:3032', LOCAL_SCMS)).toBe('http://localhost:3032');
    expect(parsePeerOrigin('http://127.0.0.1:3032', LOCAL_SCMS)).toBe('http://127.0.0.1:3032');
    expect(() => parsePeerOrigin('http://receiver.example', LOCAL_SCMS)).toThrow(
      'http://receiver.example is not a peer origin: only https',
    );
  });

  test.each([
    'http://localhost:3031',
    'https://localhost',
    'http://127.0.0.1:3031',
    'https://localhost.',
    'https://anything.localhost',
    'https://anything.localhost.',
  ])('a deployed SCMS refuses %s', (input) => {
    expect(() => parsePeerOrigin(input, DEPLOYED_SCMS)).toThrow(
      `${input} is not a peer origin: localhost is a peer only for an SCMS that runs on localhost`,
    );
  });

  test.each([
    'https://127.0.0.2',
    'https://0.0.0.0',
    'https://10.0.0.5',
    'https://169.254.169.254',
    'https://203.0.113.7',
    'https://[::1]',
    'https://[::ffff:7f00:1]',
    'https://[2001:db8::1]',
  ])('a deployed SCMS refuses the IP address %s', (input) => {
    expect(() => parsePeerOrigin(input, DEPLOYED_SCMS)).toThrow(
      `${input} is not a peer origin: a deployed SCMS takes a domain name, not an IP address`,
    );
  });

  test('an SCMS on localhost accepts an IP address', () => {
    expect(parsePeerOrigin('https://10.0.0.5', LOCAL_SCMS)).toBe('https://10.0.0.5');
  });

  test.each([
    ['https://receiver.example/path', 'it has a path'],
    ['https://receiver.example?x=1', 'it has a query'],
    ['https://receiver.example/#top', 'it has a fragment'],
    ['https://user:pass@receiver.example', 'it has a username or password'],
    ['ftp://x', 'only https'],
    ['not a url', 'not a URL'],
  ])('%s is refused because %s', (input, reason) => {
    expect(() => parsePeerOrigin(input, DEPLOYED_SCMS)).toThrow(`${input} is not a peer origin: `);
    expect(() => parsePeerOrigin(input, DEPLOYED_SCMS)).toThrow(reason);
  });
});
