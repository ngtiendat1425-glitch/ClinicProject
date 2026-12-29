import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { DepartmentSearch } from '../../components/departments/DepartmentSearch';
import { Button, Card, colors, EmptyState, Icon, PageHeader, Screen } from '../../components/ui';
import { normalizeSearch } from '../../data/catalog';
import { formatMoney } from '../../data/date';
import { useCatalog } from '../../state/CatalogProvider';

export default function DepartmentsScreen() {
  const { departments, services, doctors, ready, error, reload, isRemote } = useCatalog();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const results = services.filter(service => service.active && (!category || service.category === category)
    && normalizeSearch(service.name).includes(normalizeSearch(query)));
  if (!ready || error) return <Screen><PageHeader title="Dịch vụ & bảng giá" back />
    {!ready ? <Text>Đang tải dịch vụ…</Text> : <EmptyState title="Chưa tải được dịch vụ" message={error!} action={<Button title="Thử lại" onPress={reload} />} />}</Screen>;
  return <Screen>
    <PageHeader title="Dịch vụ & bảng giá" back />
    <Card style={s.summary}><Icon name="sparkles-outline" size={30} /><View style={s.flex}>
      <Text style={s.title}>{services.filter(item => item.active).length} dịch vụ nha khoa</Text>
      <Text style={s.copy}>{doctors.length} bác sĩ · {departments.length} nhóm dịch vụ</Text>
    </View></Card>
    <DepartmentSearch value={query} onChange={setQuery} />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
      {[{ id: '', name: 'Tất cả' }, ...departments].map(group => <Pressable key={group.id} accessibilityRole="button"
        accessibilityState={{ selected: category === group.id }} onPress={() => setCategory(group.id)} style={[s.chip, category === group.id && s.selected]}>
        <Text style={[s.chipText, category === group.id && s.selectedText]}>{group.name}</Text>
      </Pressable>)}
    </ScrollView>
    <Text style={s.title}>{results.length} dịch vụ phù hợp</Text>
    {results.map(service => {
      const group = departments.find(item => item.id === service.category);
      const doctorId = group?.doctorIds.find(id => doctors.some(doctor => doctor.id === id));
      return <Card key={service.id}>
        <View style={s.row}><View style={s.flex}><Text style={s.title}>{service.name}</Text>
          <Text style={s.copy}>{group?.name ?? service.category} · {service.durationMinutes} phút</Text></View>
          <Icon name="sparkles-outline" /></View>
        <Text style={s.price}>{formatMoney(service.price)}</Text>
        {doctorId ? <Button title="Chọn lịch hẹn" icon="calendar-outline" variant="secondary"
          onPress={() => router.push({ pathname: '/book/[id]', params: { id: doctorId, serviceId: service.id } })} />
          : <Text style={s.copy}>Phòng khám đang cập nhật lịch bác sĩ.</Text>}
      </Card>;
    })}
    {!results.length && <EmptyState title="Chưa tìm thấy dịch vụ" message="Thử một tên khác hoặc bỏ bộ lọc." action={<Button title="Xem tất cả" variant="secondary" onPress={() => { setQuery(''); setCategory(''); }} />} />}
    <Text style={s.note}>{isRemote ? 'Chi phí cuối cùng dựa trên dịch vụ thực tế và được thông báo tại phòng khám.' : 'Mức phí tham khảo. Chi phí cuối cùng do phòng khám xác nhận.'}</Text>
  </Screen>;
}
const s = StyleSheet.create({
  flex: { flex: 1 }, row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  summary: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.mint, gap: 16 },
  title: { color: colors.ink, fontSize: 15, fontWeight: '700', lineHeight: 23 },
  copy: { color: colors.muted, fontSize: 12, lineHeight: 20, marginTop: 4 },
  price: { fontSize: 22, fontWeight: '800', color: colors.teal },
  chips: { gap: 8 }, chip: { minHeight: 46, paddingHorizontal: 15, justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  selected: { backgroundColor: colors.teal, borderColor: colors.teal }, chipText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  selectedText: { color: colors.white }, note: { color: colors.muted, fontSize: 12, lineHeight: 20, textAlign: 'center' },
});
