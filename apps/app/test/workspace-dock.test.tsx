import { describe, expect, it } from '@jest/globals';
import { hasWorkspaceDock } from '../src/features/navigation/workspace-dock';

const phone = { platform: 'ios', rail: false, finRoot: false, keyboardVisible: false };

describe('workspace dock around the simulator', () => {
  it.each(['/simulate/custom', '/simulate/personal-flex'])(
    'does not remount the iOS dock on %s when Calculate dismisses the keyboard',
    (path) => {
      expect(hasWorkspaceDock({ ...phone, path, keyboardVisible: true })).toBe(false);
      expect(hasWorkspaceDock({ ...phone, path, keyboardVisible: false })).toBe(false);
    },
  );

  it('restores the dock when Back returns to Explore, except while the keyboard is open', () => {
    expect(hasWorkspaceDock({ ...phone, path: '/explore' })).toBe(true);
    expect(hasWorkspaceDock({ ...phone, path: '/explore', keyboardVisible: true })).toBe(false);
  });

  it('preserves sibling routes, layouts and platform behavior', () => {
    expect(hasWorkspaceDock({ ...phone, path: '/saved/123' })).toBe(true);
    expect(hasWorkspaceDock({ ...phone, path: '/search' })).toBe(false);
    expect(hasWorkspaceDock({ ...phone, path: '/assistant', finRoot: true })).toBe(false);
    expect(hasWorkspaceDock({ ...phone, path: '/explore', rail: true })).toBe(false);
    for (const platform of ['web', 'android'])
      expect(hasWorkspaceDock({ ...phone, platform, path: '/simulate/custom' })).toBe(true);
  });
});
