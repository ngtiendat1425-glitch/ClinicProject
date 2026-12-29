import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { DoctorCard } from '../../components/DoctorCard';
import { Button, Card, colors, EmptyState, Icon, PageHeader, Screen, type IconName } from '../../components/ui';
import { formatMoney } from '../../data/date';
import { useCatalog } from '../../state/CatalogProvider';

export default function DepartmentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getDepartment, doctors, services } = useCatalog();
  const department = getDepartment(id);
  if (!department) return <Screen><PageHeader title="Dịch vụ nha khoa" back /><EmptyState title="Không tìm thấy nhóm dịch vụ"
    message="Vui lòng chọn trong danh mục đang hoạt động." action={<Button title="Xem bảng giá" onPress={() => router.replace('/departments')} />} /></Screen>;
  const team = doctors.filter(doctor => department.doctorIds.includes(doctor.id));
  const availableServices = services.filter(service => service.active && service.category === department.id);
  return <Screen>
    <PageHeader title={department.name} back />
    <Card style={s.hero}><View style={[s.icon, { backgroundColor: department.color }]}><Icon name={department.icon as IconName} size={36} /></View>
      <Text style={s.kicker}>CHĂM SÓC RĂNG MIỆNG TẠI PHÒNG KHÁM</Text><Text style={s.copy}>{department.description}</Text>
    </Card>
    <Text style={s.heading}>Dịch vụ & giá tham khảo</Text>
    {availableServices.map(service => <Card key={service.id}><Text style={s.heading}>{service.name}</Text>
      <Text style={s.price}>{formatMoney(service.price)} <Text style={s.caption}>· {service.durationMinutes} phút</Text></Text>
      {!!team[0] && <Button title="Đặt lịch dịch vụ" variant="secondary" icon="calendar-outline"
        onPress={() => router.push({ pathname: '/book/[id]', params: { id: team[0].id, serviceId: service.id } })} />}
    </Card>)}
    <Text style={s.heading}>Bác sĩ phụ trách</Text>
    {team.map(doctor => <DoctorCard key={doctor.id} doctor={doctor} service="in-person" />)}
    <Text style={s.note}>Bác sĩ sẽ thăm khám và trao đổi kế hoạch trước khi thực hiện điều trị.</Text>
  </Screen>;
}
const s = StyleSheet.create({
  hero: { alignItems: 'center', paddingVertical: 25 }, icon: { width: 80, height: 80, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  kicker: { color: colors.teal, fontSize: 10, fontWeight: '700', textAlign: 'center', letterSpacing: .7, lineHeight: 18 },
  copy: { color: colors.muted, fontSize: 14, lineHeight: 23, textAlign: 'center' },
  heading: { color: colors.ink, fontSize: 16, fontWeight: '700', lineHeight: 23 },
  price: { color: colors.teal, fontSize: 21, fontWeight: '800' }, caption: { color: colors.muted, fontSize: 12, fontWeight: '400' },
  note: { color: colors.muted, fontSize: 12, textAlign: 'center', lineHeight: 20 },
});
