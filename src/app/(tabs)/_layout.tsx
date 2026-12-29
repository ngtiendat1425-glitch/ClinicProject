import { Tabs } from 'expo-router';
import { StyleSheet, View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, Icon, type IconName } from '../../components/ui';

function TabIcon({ name, color, focused }: { name: IconName; color: ColorValue; focused: boolean }) {
  return <View style={[styles.icon, focused && styles.active]}><Icon name={name} size={19} color={color} /></View>;
}

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  return <Tabs screenOptions={{
    headerShown: false, tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.muted,
    tabBarStyle: { backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.line,
      height: 62 + Math.max(8, insets.bottom), paddingTop: 5, paddingBottom: Math.max(8, insets.bottom),
      paddingHorizontal: 8, width: '100%', maxWidth: 720, alignSelf: 'center' },
    tabBarItemStyle: { paddingVertical: 1 },
    tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
  }}>
    <Tabs.Screen name="index" options={{ title: 'Trang chủ', tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? 'home' : 'home-outline'} color={color} focused={focused} /> }} />
    <Tabs.Screen name="doctors" options={{ title: 'Bác sĩ', tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? 'medkit' : 'medkit-outline'} color={color} focused={focused} /> }} />
    <Tabs.Screen name="appointments" options={{ title: 'Lịch hẹn', tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? 'calendar' : 'calendar-outline'} color={color} focused={focused} /> }} />
    <Tabs.Screen name="profile" options={{ title: 'Cá nhân', tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? 'person-circle' : 'person-circle-outline'} color={color} focused={focused} /> }} />
  </Tabs>;
}

const styles = StyleSheet.create({
  icon: { width: 42, height: 27, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  active: { backgroundColor: colors.tint },
});
