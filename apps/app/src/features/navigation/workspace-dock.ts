export function nativeDockDestination<Href extends string>(
  tabs: readonly (readonly [identifier: string, href: Href, ...rest: unknown[]])[],
  path: string,
  index: number,
  identifier: string,
): Href | undefined {
  const entry = tabs[index];
  if (!entry || entry[0] !== identifier || entry[1] === path) return undefined;
  // The iOS CYL bridge reports programmatic selection and taps identically.
  // After the keyboard closes, the dock is recreated with Explore already
  // selected for the pushed calculator. Do not let that re-selection replace
  // the result screen. The screen's Back button still returns to Explore.
  if (entry[1] === '/explore' && path.startsWith('/simulate/')) return undefined;
  return entry[1];
}
