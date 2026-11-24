/**
 * The one check: a grant with exactly this scope whose selector covers the resource.
 * There is no bypass: `system:admin` is an ordinary scope that reaches only `system:admin`.
 * Scope names are compared canonically, so a legacy name in `SCOPE_ALIASES` and its
 * `ext:` name are the same scope.
 */
import { canonicalScope } from '@curvenote/scms-core/server';
import type { Decision, Need, Principal, ResourceRef, ResourceSelector } from './types.js';

/** A storage key: not empty, no leading '/', and no '', '.' or '..' segment. */
export function isSafeKey(key: string): boolean {
  if (typeof key !== 'string' || key.length === 0 || key.startsWith('/')) return false;
  return key.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

/** An upload prefix: ends in '/', and the rest is a safe key. */
export function isUploadPrefix(prefix: string): boolean {
  if (typeof prefix !== 'string' || !prefix.endsWith('/')) return false;
  return isSafeKey(prefix.slice(0, -1));
}

/** The key is a safe key strictly under a valid upload prefix. */
export function underPrefix(key: string, prefix: string): boolean {
  return (
    isUploadPrefix(prefix) && isSafeKey(key) && key.startsWith(prefix) && key.length > prefix.length
  );
}

export function matches(selector: ResourceSelector, resource: ResourceRef): boolean {
  if (selector.kind === 'all') return true;
  if (selector.kind !== resource.kind) return false;
  switch (selector.kind) {
    case 'upload': {
      const ref = resource as Extract<ResourceRef, { kind: 'upload' }>;
      return ref.cdn === selector.cdn && underPrefix(ref.key, selector.keyPrefix);
    }
    case 'endpoint': {
      const ref = resource as Extract<ResourceRef, { kind: 'endpoint' }>;
      return ref.method === selector.method && ref.path === selector.path;
    }
    default: {
      const ref = resource as { id?: string };
      return typeof ref.id === 'string' && ref.id !== '' && ref.id === selector.id;
    }
  }
}

function describeResource(resource: ResourceRef | ResourceSelector): string {
  switch (resource.kind) {
    case 'platform':
      return 'the platform';
    case 'all':
      return 'everything';
    case 'upload':
      return 'keyPrefix' in resource
        ? `upload ${resource.cdn} ${resource.keyPrefix}`
        : `upload ${resource.cdn} ${resource.key}`;
    case 'endpoint':
      return `endpoint ${resource.method} ${resource.path}`;
    default:
      return `${resource.kind} ${resource.id}`;
  }
}

export function decide(principal: Principal, scope: string, resource: ResourceRef): Decision {
  const wanted = canonicalScope(scope);
  const withScope = principal.grants.filter((grant) => canonicalScope(grant.scope) === wanted);
  const grant = withScope.find((g) => matches(g.resource, resource));
  if (grant) {
    return {
      allowed: true,
      reason: `${principal.kind} holds ${scope} on ${describeResource(grant.resource)}`,
      grant,
    };
  }
  if (withScope.length === 0) {
    return { allowed: false, reason: `${principal.kind} holds no ${scope} grant` };
  }
  const held = withScope.map((g) => describeResource(g.resource)).join(', ');
  return {
    allowed: false,
    reason: `${principal.kind} holds ${scope} on ${held}, not on ${describeResource(resource)}`,
  };
}

export function authorize(principal: Principal, scope: string, resource: ResourceRef): boolean {
  return decide(principal, scope, resource).allowed;
}

/** Every need must hold; the decision is the first refusal (with `need`) or the last grant. */
export function authorizeAll(principal: Principal, needs: Need[]): Decision & { need?: Need } {
  let last: Decision = { allowed: true, reason: 'nothing needed' };
  for (const need of needs) {
    const decision = decide(principal, need.scope, need.resource);
    if (!decision.allowed) return { ...decision, need };
    last = decision;
  }
  return last;
}

/**
 * Whether the principal holds `scope` on some resource of `kind` (an `all` grant counts). For a
 * request that names no resource to check, such as staging uploads:
 * the resource it later touches is checked with `authorize` when it is named. Scope names are
 * compared canonically, as `decide` compares them.
 */
export function authorizeOnAny(
  principal: Principal,
  scope: string,
  kind: ResourceRef['kind'],
): boolean {
  // Canonical names, as `decide` compares them
  const wanted = canonicalScope(scope);
  return principal.grants.some(
    (grant) =>
      canonicalScope(grant.scope) === wanted &&
      (grant.resource.kind === 'all' || grant.resource.kind === kind),
  );
}
