import { describe, expect, it } from 'vitest';
import { parseScopeQuery, scopeQuery } from '../playerLinks';

describe('competition in the address', () => {
  it('writes nothing for the default competition', () => {
    expect(scopeQuery(null)).toBe('');
  });

  it('round-trips the Champions League, all competitions and a second league', () => {
    expect(scopeQuery('ucl')).toBe('?scope=ucl');
    expect(parseScopeQuery('?scope=ucl')).toBe('ucl');
    expect(parseScopeQuery(scopeQuery('all'))).toBe('all');
    expect(scopeQuery('league:55')).toBe('?scope=league-55');
    expect(parseScopeQuery('?scope=league-55')).toBe('league:55');
  });

  it('ignores anything else', () => {
    expect(parseScopeQuery('')).toBeNull();
    expect(parseScopeQuery('?scope=cup')).toBeNull();
    expect(parseScopeQuery('?tab=vs')).toBeNull();
  });
});
