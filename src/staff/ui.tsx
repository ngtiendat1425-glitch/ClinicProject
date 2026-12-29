import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../components/ui';

export function Choice({ label, selected, onPress, disabled }: { label: string; selected: boolean; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress}
    style={[staffStyles.choice, selected && staffStyles.selectedChoice, disabled && { opacity: .5 }]}>
    <Text style={[staffStyles.choiceText, selected && staffStyles.selectedText]}>{label}</Text>
  </Pressable>;
}
export function Fact({ label, value }: { label: string; value: string }) {
  return <View style={staffStyles.fact}><Text style={staffStyles.muted}>{label}</Text><Text style={staffStyles.text}>{value}</Text></View>;
}
export const staffStyles = StyleSheet.create({
  title: { fontSize: 18, lineHeight: 25, fontWeight: '800', color: colors.ink },
  text: { fontSize: 14, lineHeight: 22, color: colors.ink, flexShrink: 1 },
  muted: { fontSize: 13, lineHeight: 21, color: colors.muted },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: 44, paddingVertical: 11, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.line, borderRadius: 13, backgroundColor: colors.white, justifyContent: 'center' },
  selectedChoice: { borderColor: colors.teal, backgroundColor: colors.mint },
  choiceText: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  selectedText: { color: colors.teal, fontWeight: '800' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  fact: { gap: 2, flex: 1, minWidth: 110 },
  editor: { gap: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line },
  stack: { gap: 14 },
  metric: { fontSize: 27, lineHeight: 36, fontWeight: '800', color: colors.teal },
  metricCard: { flex: 1, minWidth: 140 },
});
