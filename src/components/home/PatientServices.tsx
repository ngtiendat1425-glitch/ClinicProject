import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, Icon, type IconName } from '../ui';

const services: { title: string; description: string; icon: IconName; path: '/departments' | '/appointments' | '/profile-edit'; color: string }[] = [
  { title: 'Dịch vụ & bảng giá', description: 'Chọn dịch vụ nha khoa phù hợp', icon: 'pricetags-outline', path: '/departments', color: '#EAF0FF' },
  { title: 'Lịch khám & tái khám', description: 'Theo dõi lịch hẹn với phòng khám', icon: 'calendar-outline', path: '/appointments', color: '#E8F5F1' },
  { title: 'Thông tin khách hàng', description: 'Cập nhật liên hệ và tiền sử dị ứng', icon: 'person-outline', path: '/profile-edit', color: '#FFF0DD' },
];

export function PatientServices() {
  return <View style={s.services}>{services.map(service => <Pressable key={service.path} accessibilityRole="button"
    onPress={() => router.push(service.path)}
    style={s.service}>
    <View style={[s.icon, { backgroundColor: service.color }]}><Icon name={service.icon} size={24} /></View>
    <View style={s.copy}><Text style={s.title}>{service.title}</Text><Text style={s.description}>{service.description}</Text></View>
    <Icon name="chevron-forward" size={17} color={colors.muted} />
  </Pressable>)}</View>;
}
const s = StyleSheet.create({
  services: { gap: 10 }, service: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15, minHeight: 78,
    backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 19 },
  icon: { height: 44, width: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0 }, title: { fontSize: 14, fontWeight: '700', color: colors.ink },
  description: { color: colors.muted, fontSize: 12, lineHeight: 19, marginTop: 4 },
});
