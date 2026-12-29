import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth/context';
import { type Doctor, type ServiceType, formatMoney, serviceDuration, serviceFee } from '../data/clinic';
import { DoctorPortrait } from './DoctorPortrait';
import { Card, colors, Icon } from './ui';

export function DoctorCard({ doctor, availability, service = 'in-person', date }: {
  doctor: Doctor; availability?: string; service?: ServiceType; date?: string;
}) {
  const { isDemo } = useAuth();
  return <Card style={s.card}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Xem hồ sơ ${doctor.name}`}
      onPress={() => router.push({ pathname: '/doctor/[id]', params: { id: doctor.id } })} style={s.row}>
      <DoctorPortrait doctor={doctor} size={54} />
      <View style={s.info}>
        <Text style={s.name}>{doctor.title} {doctor.name}</Text>
        <Text style={s.specialty}>{doctor.specialty}</Text>
      </View>
      {isDemo && doctor.rating > 0 && <View style={s.rating}><Icon name="star" size={12} color="#AD792F" /><Text style={s.ratingText}>{doctor.rating}</Text></View>}
    </Pressable>
    <View style={s.rule} />
    <View style={s.footer}>
      <View style={s.info}>
        <Text style={s.fee}>{formatMoney(serviceFee(doctor, service))}</Text>
        <Text style={s.availability}>{availability ?? `${serviceDuration(doctor, service)} phút · ${service === 'online' ? 'Trực tuyến' : 'Tại phòng khám'}`}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Đặt lịch với ${doctor.name}`} style={s.book}
        onPress={() => router.push({ pathname: '/book/[id]', params: { id: doctor.id, service, ...(date ? { date } : {}) } })}>
        <Text style={s.bookText}>Đặt lịch</Text><Icon name="arrow-forward-outline" size={15} color={colors.primary} />
      </Pressable>
    </View>
  </Card>;
}
const s = StyleSheet.create({
  card: { padding: 13, gap: 10, borderRadius: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 55 },
  info: { flex: 1, minWidth: 0 }, name: { fontSize: 15, lineHeight: 21, fontWeight: '700', color: colors.ink },
  specialty: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 3 },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 3, padding: 6, borderRadius: 9, backgroundColor: '#FFF5E5', alignSelf: 'flex-start' },
  ratingText: { color: '#92611E', fontSize: 12, fontWeight: '700' }, rule: { height: 1, backgroundColor: colors.line },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fee: { color: colors.ink, fontWeight: '700', fontSize: 16 }, availability: { fontSize: 12, lineHeight: 17, marginTop: 3, color: colors.muted },
  book: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, backgroundColor: colors.tint, borderRadius: 13 },
  bookText: { color: colors.primary, fontWeight: '800', fontSize: 12 },
});
