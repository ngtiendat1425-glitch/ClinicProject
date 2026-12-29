import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Field, Notice } from '../components/ui';
import { dateKey, formatMoney, isValidDate } from '../data/date';
import { apiRequest } from '../services/api';
import { parseStaffStats } from './contracts';
import { useStaff } from './StaffProvider';
import type { ClinicStats } from './types';
import { staffStyles as s } from './ui';

export function StatsPanel() {
  const { stats: remoteStats, appointments, invoices, services, treatments, demo } = useStaff();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [period, setPeriod] = useState<{ from: string; to: string; stats?: ClinicStats } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const inPeriod = (timestamp?: string) => {
    if (!period) return true;
    if (!timestamp) return false;
    const day = dateKey(new Date(timestamp));
    return day >= period.from && day <= period.to;
  };
  const periodTreatments = demo ? treatments.filter(item => inPeriod(item.createdAt)) : [];
  const counts = new Map<string, number>();
  for (const treatment of periodTreatments) for (const id of treatment.serviceIds) {
    counts.set(id, (counts.get(id) ?? 0) + (treatment.serviceQuantities?.[id] ?? 1));
  }
  const stats = demo ? {
    visits: period ? periodTreatments.length : appointments.filter(item => item.status === 'completed').length,
    revenue: invoices.filter(item => item.status === 'paid' && inPeriod(item.paidAt)).reduce((total, item) => total + item.total, 0),
    pendingAppointments: appointments.filter(item => item.status === 'pending').length,
    unpaidInvoices: invoices.filter(item => item.status === 'unpaid').length,
    popularServices: [...counts].map(([id, count]) => ({ name: services.find(item => item.id === id)?.name ?? id, count })).sort((a, b) => b.count - a.count),
  } : period?.stats ?? remoteStats;
  async function applyPeriod() {
    setError('');
    if (!isValidDate(from) || !isValidDate(to) || from > to) {
      setError('Nhập hai ngày hợp lệ theo YYYY-MM-DD. Ngày kết thúc phải từ ngày bắt đầu.');
      return;
    }
    if (demo) { setPeriod({ from, to }); return; }
    setLoading(true);
    try {
      const result = parseStaffStats(await apiRequest<unknown>(`/staff/stats?from=${from}&to=${to}`));
      if (!result) throw new Error('Chưa có dữ liệu thống kê.');
      setPeriod({ from, to, stats: result });
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Không thể tải thống kê theo kỳ.'); }
    finally { setLoading(false); }
  }
  return <>
    <Text style={s.title}>Tổng quan hoạt động</Text>
    <Card>
      <Field label="Từ ngày (YYYY-MM-DD)" value={from} onChangeText={setFrom} maxLength={10} editable={!loading} />
      <Field label="Đến ngày (YYYY-MM-DD)" value={to} onChangeText={setTo} maxLength={10} editable={!loading} />
      <Button title="Xem theo kỳ" onPress={() => void applyPeriod()} loading={loading} />
      {period && <Button title="Xem toàn bộ" variant="secondary" disabled={loading} onPress={() => { setPeriod(null); setFrom(''); setTo(''); setError(''); }} />}
    </Card>
    {error && <Notice tone="error">{error}</Notice>}
    <Text style={s.muted}>{period ? `Kỳ ${period.from} đến ${period.to}. ` : 'Toàn bộ thời gian. '}Lượt khám tính theo ngày hoàn tất, doanh thu theo ngày thực thu. Lịch chờ và hóa đơn chưa thu tính tại thời điểm hiện tại.</Text>
    {!stats ? <Notice>Chưa có dữ liệu thống kê. Tải lại để lấy số liệu từ máy chủ.</Notice> : <>
    <View style={s.choices}>
      {[['Lượt đã khám', String(stats.visits)], ['Doanh thu đã thu', formatMoney(stats.revenue)], ['Lịch chờ xác nhận', String(stats.pendingAppointments)], ['Hóa đơn chưa thu', String(stats.unpaidInvoices)]].map(([label, value]) => <Card key={label} style={s.metricCard}><Text style={s.muted}>{label}</Text><Text style={s.metric}>{value}</Text></Card>)}
    </View>
    <Card><Text style={s.title}>Dịch vụ phổ biến</Text>
      {!stats.popularServices.length && <Text style={s.muted}>Chưa có dịch vụ được ghi nhận trong phiếu điều trị.</Text>}
      {stats.popularServices.map((item, index) => <View key={`${item.name}-${index}`} style={s.row}><Text style={[s.text, { flex: 1 }]}>{index + 1}. {item.name}</Text><Text style={s.text}>{item.count} lượt</Text></View>)}
    </Card>
    </>}
  </>;
}
