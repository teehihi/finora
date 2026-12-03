import { describe, expect, it } from '@jest/globals';
import { nativeDockDestination } from '../src/features/navigation/workspace-dock';

const tabs = [
  ['home', '/home'],
  ['explore', '/explore'],
  ['ai', '/assistant'],
  ['loans', '/loans'],
  ['profile', '/profile'],
] as const;

describe('iOS native dock navigation', () => {
  it.each(['/simulate/custom', '/simulate/personal-flex'])(
    'does not replace %s when the recreated dock reports the already-selected Explore tab',
    (path) => {
      expect(nativeDockDestination(tabs, path, 1, 'explore')).toBeUndefined();
    },
  );

  it.each([
    [0, 'home', '/home'],
    [2, 'ai', '/assistant'],
    [3, 'loans', '/loans'],
    [4, 'profile', '/profile'],
  ] as const)(
    'still navigates away from the calculator when a different tab is selected',
    (index, id, href) => {
      expect(nativeDockDestination(tabs, '/simulate/custom', index, id)).toBe(href);
    },
  );

  it('preserves Explore access and parent re-selection outside the calculator', () => {
    expect(nativeDockDestination(tabs, '/home', 1, 'explore')).toBe('/explore');
    expect(nativeDockDestination(tabs, '/saved/123', 3, 'loans')).toBe('/loans');
  });

  it('ignores exact-route echoes and invalid native bridge payloads', () => {
    expect(nativeDockDestination(tabs, '/explore', 1, 'explore')).toBeUndefined();
    expect(nativeDockDestination(tabs, '/simulate/custom', 1, 'home')).toBeUndefined();
    expect(nativeDockDestination(tabs, '/simulate/custom', 99, 'explore')).toBeUndefined();
  });
});
