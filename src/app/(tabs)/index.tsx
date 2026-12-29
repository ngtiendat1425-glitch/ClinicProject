import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DoctorCard } from '../../components/DoctorCard';
import { HeroCard } from '../../components/home/HeroCard';
import { PatientServices } from '../../components/home/PatientServices';
import { SearchBox } from '../../components/SearchBox';
import { Badge, Card, colors, EmptyState, Icon, type IconName, Screen } from '../../components/ui';
import { appointmentStart, formatDate, normalizeSearch } from '../../data/clinic';
import { useCatalog } from '../../state/CatalogProvider';
import { useClinic } from '../../state/ClinicProvider';
import { useNow } from '../../hooks/useNow';
import { FontAwesome5 } from '@expo/vector-icons';

export default function HomeScreen() {
  const { patient, appointments, notifications } = useClinic();
  const { departments, doctors, getDoctor } = useCatalog();
  const [query, setQuery] = useState('');
  const now = useNow();
  const unread = notifications.filter(item => !item.read).length;
  const upcoming = appointments.filter(a => ['pending', 'confirmed'].includes(a.status) && appointmentStart(a) > now)
    .sort((a, b) => appointmentStart(a) - appointmentStart(b))[0];
  const upcomingDoctor = upcoming ? getDoctor(upcoming.doctorId) : null;
  const shown = doctors.filter(d => normalizeSearch(`${d.name} ${d.specialty}`).includes(normalizeSearch(query))).slice(0, 3);
  const firstName = patient.name.trim().split(/\s+/).slice(-2).join(' ');
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', hourCycle: 'h23' }).format(new Date(now)));
  const goToSearch = () => router.push({ pathname: '/doctors', params: { q: query } });
  return <Screen style={s.screen}>
    <View style={s.header}>
      <View style={s.top}>
        <View style={s.mark}><FontAwesome5 name="tooth" size={18} color={colors.white} /></View>
        <Text style={[s.brandText, s.flex]}>Nha khoa An Tâm</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Thông báo, ${unread} chưa đọc`}
          style={s.bell} onPress={() => router.push('/notifications')}>
          <Icon name="notifications-outline" color={colors.primary} />
          {unread > 0 && <View style={s.dot} />}
        </Pressable>
      </View>
      <View style={s.welcome}>
        <Text style={s.greeting}>Chào {hour < 12 ? 'buổi sáng' : hour < 18 ? 'buổi chiều' : 'buổi tối'},</Text>
        <Text accessibilityRole="header" style={s.name}>{firstName}</Text>
      </View>
      <SearchBox value={query} onChange={setQuery} onSubmit={goToSearch} />
    </View>
    {!query && <HeroCard />}
    {!!upcoming && !!upcomingDoctor && !query && <Pressable accessibilityRole="button" accessibilityLabel="Xem lịch hẹn sắp tới"
      onPress={() => router.push({ pathname: '/appointment/[id]', params: { id: upcoming.id } })}>
      <Card style={s.upcoming}>
        <View style={s.upcomingHeader}><Text style={s.upcomingLabel}>Lịch hẹn sắp tới</Text><Badge status={upcoming.status} /></View>
        <View style={s.upcomingRow}>
          <View style={s.calendar}><Icon name="calendar-outline" size={20} color={colors.primary} /></View>
          <View style={s.flex}><Text style={s.upcomingTitle}>{upcomingDoctor.name}</Text>
            <Text style={s.upcomingTime}>{upcoming.time} · {formatDate(upcoming.date)}</Text></View>
          <Icon name="chevron-forward" size={18} color={colors.primary} />
        </View>
      </Card>
    </Pressable>}
    {!query && <>
      <View style={s.section}><Text style={s.sectionTitle}>Dịch vụ nha khoa</Text><Pressable accessibilityRole="button" style={s.linkArea}
        onPress={() => router.push('/departments')}><Text style={s.link}>Xem tất cả ›</Text></Pressable></View>
      <View style={s.specialties}>
        {departments.filter(item => item.kind === 'clinical').slice(0, 6).map((department, index) => <Pressable key={department.id} accessibilityRole="button"
          onPress={() => router.push({ pathname: '/departments/[id]', params: { id: department.id } })} style={s.specialty}>
          <View style={[s.specialtyIcon, { backgroundColor: serviceTints[index % serviceTints.length] }]}><Icon name={department.icon as IconName} size={24} color={colors.primary} /></View>
          <Text style={s.specialtyName}>{department.name}</Text>
        </Pressable>)}
      </View>
    </>}
    <View style={s.section}><Text style={[s.sectionTitle, s.flex]}>{query ? 'Kết quả tìm kiếm' : 'Bác sĩ nha khoa'}</Text>
      <Pressable accessibilityRole="button" onPress={goToSearch} style={s.linkArea}><Text style={s.link}>Xem tất cả ›</Text></Pressable></View>
    {shown.map(doctor => <DoctorCard key={doctor.id} doctor={doctor} />)}
    {!shown.length && <EmptyState title="Chưa tìm thấy bác sĩ" message="Thử tên hoặc chuyên khoa khác. Bạn có thể tìm kiếm không dấu." icon="search-outline" />}
    {!query && <><Text style={s.sectionTitle}>Dịch vụ dành cho bạn</Text><PatientServices /></>}
  </Screen>;
}
const serviceTints = ['#E4F4ED', '#E8F1F7', '#F3EDE0', '#E7F0ED'];
const s = StyleSheet.create({
  screen: { paddingTop: 12, gap: 13 },
  flex: { flex: 1, minWidth: 0 },
  header: { gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mark: { width: 40, height: 40, borderRadius: 13, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  brandText: { color: colors.ink, fontWeight: '800', fontSize: 16 },
  bell: { height: 44, width: 44, borderRadius: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', width: 9, height: 9, borderRadius: 5, right: 9, top: 8, backgroundColor: '#C87942', borderWidth: 1, borderColor: colors.white },
  welcome: { gap: 3 },
  greeting: { color: colors.muted, fontSize: 14 }, name: { fontSize: 29, lineHeight: 35, fontWeight: '800', color: colors.ink, letterSpacing: -.55 },
  upcoming: { padding: 14, gap: 10 },
  upcomingHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' },
  upcomingRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  calendar: { width: 37, height: 37, backgroundColor: colors.tint, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  upcomingLabel: { fontSize: 13, color: colors.primary, fontWeight: '700' }, upcomingTitle: { fontSize: 14, fontWeight: '700', color: colors.ink },
  upcomingTime: { fontSize: 12, color: colors.muted, marginTop: 3, lineHeight: 17 },
  section: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 4 },
  sectionTitle: { fontSize: 19, fontWeight: '700', color: colors.ink, letterSpacing: -.25 },
  linkArea: { minHeight: 44, justifyContent: 'center', paddingLeft: 8 }, link: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  specialties: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  specialty: { flexBasis: '30%', flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 6, padding: 8,
    minHeight: 88, borderWidth: 1, borderColor: colors.line, borderRadius: 16, backgroundColor: colors.white },
  specialtyIcon: { height: 38, width: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  specialtyName: { color: colors.ink, fontSize: 11, lineHeight: 15, fontWeight: '700', textAlign: 'center' },
});
