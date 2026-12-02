import { useState } from 'react';
import { Download, Smartphone } from 'lucide-react-native';
import { Platform, View } from 'react-native';
import { Action, Dialog, Text, useDesign } from '@finora/ui';
import { tokens } from '@finora/design-tokens';
import { webInstallStrings } from '@finora/i18n';

const apkUrl = 'https://github.com/teehihi/finora/releases/download/android-v0.1.0/finora.apk';

export function InstallActions() {
  const { colors, locale } = useDesign();
  const [iosOpen, setIosOpen] = useState(false);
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
  return (
    <View style={{ gap: 8, marginTop: 4 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Action
          label={copy.android}
          style={actionStyle}
          onPress={() => window.location.assign(apkUrl)}
        >
          <Download size={17} color={colors.primary} />
          <Text small bold style={{ color: colors.primary }}>
            {copy.android}
          </Text>
        </Action>
        <Action
          label={copy.ios}
          style={actionStyle}
          expanded={iosOpen}
          onPress={() => setIosOpen(true)}
        >
          <Smartphone size={17} color={colors.primary} />
          <Text small bold style={{ color: colors.primary }}>
            {copy.ios}
          </Text>
        </Action>
      </View>
      {iosOpen ? (
        <Dialog title={copy.iosTitle} visible onClose={() => setIosOpen(false)}>
          {copy.iosSteps.map((step, index) => (
            <View key={step} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
              <Text bold style={{ color: colors.primary }}>
                {index + 1}.
              </Text>
              <Text style={{ flex: 1 }}>{step}</Text>
            </View>
          ))}
          <Text small style={{ color: colors.muted }}>
            {copy.iosHint}
          </Text>
        </Dialog>
      ) : null}
    </View>
  );
}
