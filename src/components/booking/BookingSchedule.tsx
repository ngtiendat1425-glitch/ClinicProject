import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card, colors, Icon } from '../ui';
import { formatDate, serviceLabels, type Doctor, type ServiceType } from '../../data/clinic';

type Day = { date: string; label: string; day: string };

export function ServicePicker({ doctor, value, onChange }: {
  doctor: Doctor; value: ServiceType; onChange: (value: ServiceType) => void;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>1. Hình thức khám</Text>
      <View style={styles.serviceRow}>
        {(['in-person', 'online'] as const).filter(service => service !== 'online' || doctor.supportsOnline !== false).map((service) => (
          <Pressable key={service} accessibilityRole="radio"
            accessibilityState={{ checked: value === service }} aria-checked={value === service} onPress={() => onChange(service)}
            style={[styles.serviceCard, value === service && styles.serviceSelected]}>
            <Icon name={service === 'online' ? 'videocam-outline' : 'medkit-outline'} size={24}
              color={value === service ? colors.teal : colors.muted} />
            <Text style={[styles.serviceName, value === service && styles.teal]}>{serviceLabels[service]}</Text>
            <Text style={styles.meta}>{service === 'online' ? '20 phút' : `${doctor.durationMinutes} phút`}</Text>
            {value === service && <View style={styles.selectedMark}>
              <Icon name="checkmark-circle" size={19} color={colors.teal} />
            </View>}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function BookingSchedule({ days, date, time, slots, loading, failed, onDateChange, onTimeChange }: {
  days: Day[]; date: string; time: string; slots: string[]; loading?: boolean; failed?: boolean;
  onDateChange: (date: string) => void; onTimeChange: (time: string) => void;
}) {
  return (
    <>
      <View style={styles.section}>
        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>Ngày khám</Text>
          {date && <Text style={styles.month}>Tháng {date.slice(5, 7)}/{date.slice(0, 4)}</Text>}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayRow}>
          {days.map((item) => {
            const selected = item.date === date;
            return (
              <Pressable key={item.date} accessibilityRole="radio" accessibilityLabel={formatDate(item.date)}
                accessibilityState={{ checked: selected }} aria-checked={selected} onPress={() => onDateChange(item.date)}
                style={[styles.day, selected && styles.daySelected]}>
                <Text style={[styles.dayLabel, selected && styles.white]}>{item.label}</Text>
                <Text style={[styles.dayNumber, selected && styles.white]}>{item.date.slice(8)}</Text>
                {item.date.slice(0, 7) !== date.slice(0, 7) && <Text style={styles.dayLabel}>T{item.date.slice(5, 7)}</Text>}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      <View style={styles.section}>
        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>Khung giờ trống</Text><Text style={styles.meta}>{slots.length > 0 ? `${slots.length} khung giờ` : 'Giờ Việt Nam'}</Text>
        </View>
        {slots.length > 0 ? (
          <View style={styles.periods}>
            {periods.map(({ label, from, to }) => {
              const times = slots.filter(slot => slot >= from && slot < to);
              if (!times.length) return null;
              return <View key={label} style={styles.period}>
                <Text style={styles.periodTitle}>{label}</Text>
                <View style={styles.timeGrid}>
                  {times.map(slot => <Pressable key={slot} accessibilityRole="radio" accessibilityState={{ checked: time === slot }} aria-checked={time === slot}
                    accessibilityLabel={`Khám lúc ${slot}`} onPress={() => onTimeChange(slot)}
                    style={[styles.time, time === slot && styles.timeSelected]}>
                    <Text style={[styles.timeLabel, time === slot && styles.timeSelectedText]}>{slot}</Text>
                  </Pressable>)}
                </View>
              </View>;
            })}
          </View>
        ) : !failed && <Card><Text style={styles.emptySlots}>{loading ? 'Đang kiểm tra lịch trống…' : 'Ngày này đã hết khung giờ phù hợp. Bạn có thể chọn ngày khác.'}</Text></Card>}
      </View>
    </>
  );
}

const periods = [
  { label: 'Buổi sáng', from: '00:00', to: '12:00' },
  { label: 'Buổi chiều', from: '12:00', to: '17:00' },
  { label: 'Buổi tối', from: '17:00', to: '24:00' },
];
const styles = StyleSheet.create({
  section: { marginBottom: 4 }, sectionTitle: { fontSize: 17, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8 },
  meta: { fontSize: 12, color: colors.muted, marginTop: 4, lineHeight: 18 },
  serviceRow: { flexDirection: 'row', gap: 12, marginTop: 12 },
  serviceCard: { flex: 1, padding: 16, minHeight: 126, borderRadius: 17, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, gap: 3 },
  serviceSelected: { borderColor: colors.teal, backgroundColor: colors.mint },
  serviceName: { color: colors.ink, fontSize: 13, fontWeight: '700', marginTop: 7 }, teal: { color: colors.teal },
  selectedMark: { position: 'absolute', top: 12, right: 11 },
  month: { fontSize: 12, color: colors.primary, backgroundColor: colors.tint, paddingVertical: 6, paddingHorizontal: 9, borderRadius: 9, fontWeight: '700' },
  dayRow: { gap: 8, paddingBottom: 2 },
  day: { minWidth: 61, minHeight: 76, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 15, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', gap: 2 },
  daySelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  dayLabel: { fontSize: 11, color: colors.muted }, dayNumber: { fontSize: 22, color: colors.ink, fontWeight: '700' }, white: { color: colors.white },
  periods: { gap: 12 }, period: { gap: 7 }, periodTitle: { fontSize: 12, color: colors.muted, fontWeight: '700' },
  timeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  time: { width: '30%', flexGrow: 1, maxWidth: '32%', minHeight: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, borderRadius: 11 },
  timeSelected: { backgroundColor: colors.tint, borderColor: colors.primary },
  timeSelectedText: { color: colors.primary },
  timeLabel: { fontSize: 14, color: colors.ink, fontWeight: '700' },
  emptySlots: { color: colors.ink, fontSize: 14, lineHeight: 22 },
});
