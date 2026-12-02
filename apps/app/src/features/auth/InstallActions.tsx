import { useState } from 'react';
import { Download, Smartphone } from 'lucide-react-native';
import { Platform, View } from 'react-native';
import { Action, Text, useDesign } from '@finora/ui';
import { tokens } from '@finora/design-tokens';
import { webInstallStrings } from '@finora/i18n';

const bundledApkPath = '/downloads/finora.apk';
const apkUrl = (() => {
  const value = process.env.EXPO_PUBLIC_ANDROID_APK_URL?.trim();
  if (!value) return;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch {
    return;
  }
})();

export function InstallActions() {
  const { colors, locale } = useDesign();
  const [open, setOpen] = useState<'android' | 'ios' | null>(null);
  const [checkingApk, setCheckingApk] = useState(false);
  if (Platform.OS !== 'web') return null;

  const copy = webInstallStrings[locale];
  const actionStyle = {
    flex: 1,
    minWidth: 135,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 8,
    backgroundColor: colors.secondary,
    borderRadius: tokens.radius.control,
  } as const;
  const toggle = (platform: 'android' | 'ios') => {
    setOpen((current) => (current === platform ? null : platform));
  };
  const downloadApk = async () => {
    if (apkUrl) {
      window.location.assign(apkUrl);
      return;
    }
    if (open === 'android') {
      setOpen(null);
      return;
    }
    setCheckingApk(true);
    try {
      const response = await fetch(bundledApkPath, {
        method: 'HEAD',
        signal: AbortSignal.timeout(3500),
      });
      const type = response.headers.get('Content-Type');
      if (
        response.ok &&
        /^(application\/vnd\.android\.package-archive|application\/octet-stream)\b/.test(type ?? '')
      ) {
        const link = document.createElement('a');
        link.href = bundledApkPath;
        link.download = 'finora.apk';
        link.click();
        return;
      }
    } catch {
      // Keep the web sign-in usable even when the file cannot be reached.
    } finally {
      setCheckingApk(false);
    }
    setOpen((current) => (current === open ? 'android' : current));
  };

  return (
    <View style={{ gap: 8, marginTop: 4 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Action
          label={copy.android}
          style={actionStyle}
          expanded={apkUrl ? undefined : open === 'android'}
          disabled={checkingApk}
          onPress={downloadApk}
        >
          <Download size={17} color={colors.primary} />
          <Text small bold style={{ color: colors.primary }}>
            {copy.android}
          </Text>
        </Action>
        <Action
          label={copy.ios}
          style={actionStyle}
          expanded={open === 'ios'}
          onPress={() => toggle('ios')}
        >
          <Smartphone size={17} color={colors.primary} />
          <Text small bold style={{ color: colors.primary }}>
            {copy.ios}
          </Text>
        </Action>
      </View>
      {open ? (
        <View
          accessibilityLiveRegion="polite"
          style={{
            backgroundColor: colors.elevated,
            borderRadius: tokens.radius.control,
            gap: 4,
            padding: 12,
          }}
        >
          {open === 'ios' ? (
            <>
              <Text small bold>
                {copy.iosTitle}
              </Text>
              <Text small>{copy.iosSteps}</Text>
            </>
          ) : (
            <Text small>{copy.androidUnavailable}</Text>
          )}
        </View>
      ) : null}
    </View>
  );
}
