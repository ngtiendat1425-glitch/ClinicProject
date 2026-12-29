import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ClinicPhoto } from '../ClinicPhoto';
import { colors, Icon } from '../ui';

export function HeroCard() {
  return <View style={s.card}>
    <View style={s.copy}>
      <Text style={s.title}>Nụ cười khỏe mỗi ngày</Text>
      <Text style={s.description}>Chọn bác sĩ và giờ khám phù hợp.</Text>
      <Pressable accessibilityRole="button" onPress={() => router.push('/doctors')} style={s.button}>
        <Text style={s.buttonText}>Đặt lịch ngay</Text><Icon name="arrow-forward" size={15} color={colors.deep} />
      </Pressable>
    </View>
    <View style={s.photo}><ClinicPhoto /></View>
  </View>;
}
const s = StyleSheet.create({
  card: { flexDirection: 'row', backgroundColor: colors.deep, borderRadius: 23, overflow: 'hidden', minHeight: 182 },
  copy: { flex: 1.3, minWidth: 0, padding: 15, gap: 8, justifyContent: 'center' },
  photo: { flex: 1, overflow: 'hidden', backgroundColor: colors.tint },
  title: { color: colors.white, fontSize: 25, lineHeight: 28, fontWeight: '800', letterSpacing: -.5 },
  description: { fontSize: 12, lineHeight: 17, color: '#DAEEE7' },
  button: { minHeight: 44, flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: '#CBF0DE',
    alignSelf: 'flex-start', borderRadius: 12, paddingHorizontal: 10, marginTop: 2 },
  buttonText: { color: colors.deep, fontSize: 12, fontWeight: '800', flexShrink: 1 },
});
