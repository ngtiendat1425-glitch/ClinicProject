import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { DentalService } from '../../data/dental';
import { formatMoney } from '../../data/date';
import { colors, Icon } from '../ui';

export function DentalServicePicker({ services, value, onChange }: {
  services: DentalService[]; value: string; onChange: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const selected = services.find(service => service.id === value);
  return <View style={s.section}>
    <Text style={s.title}>Dịch vụ nha khoa</Text>
    {selected ? <Pressable accessibilityRole="button" accessibilityLabel={`Chọn dịch vụ nha khoa. Đang chọn ${selected.name}`}
      accessibilityState={{ expanded, disabled: services.length < 2 }} disabled={services.length < 2} onPress={() => setExpanded(!expanded)}
      style={[s.option, s.selected]}>
      <View style={s.symbol}><Icon name="medkit-outline" size={20} color={colors.primary} /></View>
      <View style={s.copy}><Text style={s.name}>{selected.name}</Text><Text style={s.meta}>{formatMoney(selected.price)} · {selected.durationMinutes} phút</Text></View>
      {services.length > 1 && <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={colors.primary} />}
    </Pressable> : <Text style={s.meta}>Bác sĩ chưa có dịch vụ mở đặt lịch.</Text>}
    {expanded && services.map(service => <Pressable key={service.id} accessibilityRole="radio"
      accessibilityState={{ checked: value === service.id }} aria-checked={value === service.id}
      onPress={() => { onChange(service.id); setExpanded(false); }} style={[s.option, value === service.id && s.selected]}>
      <View style={s.copy}><Text style={s.name}>{service.name}</Text><Text style={s.meta}>{formatMoney(service.price)} · {service.durationMinutes} phút</Text></View>
      <Icon name={value === service.id ? 'radio-button-on' : 'radio-button-off'} size={22} color={colors.primary} />
    </Pressable>)}
  </View>;
}
const s = StyleSheet.create({
  section: { gap: 8 }, title: { fontSize: 17, fontWeight: '700', color: colors.ink },
  option: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 9, padding: 11, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, borderRadius: 16 },
  selected: { borderColor: colors.lavenderLine, backgroundColor: colors.tint }, copy: { flex: 1, minWidth: 0 },
  symbol: { width: 35, height: 35, borderRadius: 12, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 14, fontWeight: '700', color: colors.ink, lineHeight: 19 }, meta: { fontSize: 12, color: colors.muted, marginTop: 3 },
});
