// The iOS calculator is a pushed detail with its own Back button. Keep the dock
// out of this route, including while the decimal keyboard closes and the result
// scrolls into view. Otherwise the native dock remounts over the form and can
// send a tab selection to Expo Router while a calculation is being revealed.
export function hasWorkspaceDock({
  path,
  platform,
  rail,
  keyboardVisible,
  finRoot,
}: {
  path: string;
  platform: string;
  rail: boolean;
  keyboardVisible: boolean;
  finRoot: boolean;
}) {
  return (
    !rail &&
    !keyboardVisible &&
    !finRoot &&
    path !== '/search' &&
    !(platform === 'ios' && path.startsWith('/simulate/'))
  );
}
