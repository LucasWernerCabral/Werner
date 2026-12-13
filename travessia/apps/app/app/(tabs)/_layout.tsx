import { Tabs } from 'expo-router';
import { Icon, type IconName } from '../../src/components';
import { colors, fonts } from '../../src/theme';

const icon =
  (name: IconName) =>
  ({ color }: { color: string }) => <Icon name={name} color={color} size={22} />;

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSubtle,
        tabBarStyle: { borderTopColor: colors.border, backgroundColor: colors.white, height: 64, paddingTop: 6 },
        tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 11, marginBottom: 6 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Início', tabBarIcon: icon('home') }} />
      <Tabs.Screen name="explore" options={{ title: 'Explorar', tabBarIcon: icon('compass') }} />
      <Tabs.Screen name="trip" options={{ title: 'Meu Intercâmbio', tabBarIcon: icon('suitcase') }} />
      <Tabs.Screen name="help" options={{ title: 'Ajuda', tabBarIcon: icon('headset') }} />
      {/* Favoritos saiu da barra para dar lugar à Ajuda; abre pelo Perfil e pelos corações. */}
      <Tabs.Screen name="favorites" options={{ title: 'Favoritos', href: null }} />
      <Tabs.Screen name="profile" options={{ title: 'Perfil', tabBarIcon: icon('user') }} />
    </Tabs>
  );
}
