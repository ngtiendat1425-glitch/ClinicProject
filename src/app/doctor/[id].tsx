import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../../auth/context';
import { DoctorPortrait } from '../../components/DoctorPortrait';
import { Button, Card, colors, EmptyState, Icon, PageHeader, Screen } from '../../components/ui';
import { bookingDays, formatMoney, getAvailableTimes } from '../../data/clinic';
import { useCatalog } from '../../state/CatalogProvider';
import { useClinic } from '../../state/ClinicProvider';
import { useNow } from '../../hooks/useNow';

export default function DoctorDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getDoctor, isRemote, services, departments } = useCatalog();
  const doctor = getDoctor(id);
  const { appointments } = useClinic();
  const { isDemo } = useAuth();
  const now = useNow();
  if (!doctor) return <Screen><PageHeader title="Hồ sơ bác sĩ" back /><EmptyState title="Không tìm thấy bác sĩ"
    message="Vui lòng chọn bác sĩ trong danh sách hiện có." action={<Button title="Tìm bác sĩ" onPress={() => router.replace('/doctors')} />} /></Screen>;
  const days = bookingDays(4);
  const categories = departments.filter(group => group.doctorIds.includes(doctor.id)).map(group => group.id);
  const offeredServices = services.filter(service => service.active && categories.includes(service.category));
  const available = days.filter(day => getAvailableTimes(doctor.id, day.date, 'in-person', appointments, now).length > 0);
  const booking = offeredServices.length ? <Button title="Đặt lịch khám" icon="calendar-outline" onPress={() =>
    router.push({ pathname: '/book/[id]', params: { id: doctor.id } })} /> : undefined;
  return <Screen footer={booking}>
    <PageHeader title="Hồ sơ bác sĩ" back />
    <View style={s.profile}>
      <View style={s.profileTop}>
        <View style={s.profileCopy}>
          <Text style={s.credential}>{doctor.title}</Text>
          <Text accessibilityRole="header" style={s.name}>{doctor.name}</Text>
          <Text style={s.specialty}>{doctor.specialty}</Text>
        </View>
        <DoctorPortrait doctor={doctor} size={104} featured />
      </View>
      <View style={s.stats}>
        <View style={s.stat}>
          <Text style={s.value}>{doctor.experience} năm</Text><Text style={s.caption}>Kinh nghiệm</Text>
        </View>
        <View style={s.stat}>
          <Text style={s.value}>{formatMoney(doctor.fee)}</Text><Text style={s.caption}>Phí khám tham khảo</Text>
        </View>
        {isDemo && doctor.rating > 0 && <View style={s.stat}>
          <Text style={s.value}>{doctor.rating}/5</Text><Text style={s.caption}>Đánh giá mẫu</Text>
        </View>}
      </View>
    </View>
    {(!!doctor.bio || doctor.languages.length > 0) && <Card><Text style={s.heading}>Về bác sĩ</Text>
      {!!doctor.bio && <Text style={s.copy}>{doctor.bio}</Text>}
      {doctor.languages.length > 0 && <View style={s.infoLine}><Icon name="language-outline" size={19} color={colors.primary} /><Text style={s.copy}>{doctor.languages.join(', ')}</Text></View>}
    </Card>}
    {doctor.education.length > 0 && <Card><Text style={s.heading}>Chuyên môn & đào tạo</Text>{doctor.education.map(item => <View key={item} style={s.infoLine}>
      <Icon name="checkmark-circle-outline" size={19} color={colors.primary} /><Text style={[s.copy, s.flex]}>{item}</Text></View>)}</Card>}
    <Text style={s.heading}>Dịch vụ phụ trách</Text>
    {!offeredServices.length && <Card><Text style={s.copy}>Bác sĩ chưa có dịch vụ mở đặt lịch.</Text></Card>}
    {offeredServices.map(service => <Card key={service.id} style={s.serviceCard}>
      <View style={s.serviceHead}><Text style={[s.serviceTitle, s.flex]}>{service.name}</Text><Text style={s.price}>{formatMoney(service.price)}</Text></View>
      <Text style={s.copy}>{service.durationMinutes} phút · Khám tại phòng khám</Text>
      <Button title="Chọn khung giờ" icon="calendar-outline" variant="secondary"
        onPress={() => router.push({ pathname: '/book/[id]', params: { id: doctor.id, serviceId: service.id } })} />
    </Card>)}
    {!isRemote && <Card><Text style={s.heading}>Lịch trống gần nhất</Text>
      {available.length ? available.map(day => <View key={day.date} style={s.day}><Text style={s.dayTitle}>{day.label}, {day.day}</Text>
        <Text style={s.dayTimes}>{getAvailableTimes(doctor.id, day.date, 'in-person', appointments).slice(0, 4).join('  ·  ')}</Text></View>)
        : <Text style={s.copy}>Các ngày gần nhất đã kín lịch. Bạn có thể chọn ngày khác khi đặt khám.</Text>}
    </Card>}
    {!isRemote && <Text style={s.disclaimer}>Thông tin tham khảo. Lịch và chi phí do phòng khám xác nhận.</Text>}
  </Screen>;
}
const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 }, profile: { borderRadius: 25, padding: 15, backgroundColor: colors.deep, gap: 14 },
  profileTop: { flexDirection: 'row', alignItems: 'center', gap: 12 }, profileCopy: { flex: 1, minWidth: 0, gap: 5 },
  credential: { color: '#E6E0FC', fontSize: 12, fontWeight: '700' },
  name: { color: colors.white, fontSize: 25, lineHeight: 29, fontWeight: '700', letterSpacing: -.45 },
  specialty: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: '#E7E1FD' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { flexGrow: 1, flexBasis: 73, padding: 9, backgroundColor: '#433A7A', borderRadius: 13, gap: 3 },
  value: { fontSize: 15, color: colors.white, fontWeight: '700' },
  caption: { fontSize: 11, lineHeight: 15, color: '#EEEAFD' }, heading: { fontSize: 18, color: colors.ink, fontWeight: '700' },
  copy: { fontSize: 14, lineHeight: 23, color: colors.muted }, infoLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  serviceCard: { gap: 8 }, serviceHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  serviceTitle: { fontSize: 15, lineHeight: 21, fontWeight: '800', color: colors.ink }, price: { fontSize: 15, fontWeight: '800', color: colors.primary },
  day: { paddingVertical: 8, gap: 6 }, dayTitle: { fontSize: 14, color: colors.ink, fontWeight: '600' }, dayTimes: { fontSize: 13, color: colors.primary },
  disclaimer: { fontSize: 12, lineHeight: 20, color: colors.muted, textAlign: 'center' },
});
