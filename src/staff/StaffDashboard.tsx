import { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useAuth } from '../auth/context';
import { Button, Card, colors, Notice, PageHeader, Screen } from '../components/ui';
import { AdminPanel } from './AdminPanel';
import { AppointmentsPanel } from './AppointmentsPanel';
import { InvoicesPanel } from './InvoicesPanel';
import { useStaff } from './StaffProvider';
import { StatsPanel } from './StatsPanel';
import { TreatmentsPanel } from './TreatmentsPanel';
import { Choice, staffStyles as s } from './ui';

type Module = 'appointments' | 'treatments' | 'invoices' | 'management' | 'stats';
export function StaffDashboard() {
  const { account, logout, busy: authBusy } = useAuth();
  const { role, ready, busy, error, demo, refresh } = useStaff();
  const [module, setModule] = useState<Module>('appointments');
  const clinical = role === 'doctor' || role === 'admin';
  const billing = role === 'receptionist' || role === 'admin';
  const modules: { id: Module; label: string }[] = [{ id: 'appointments', label: 'Lịch hẹn' }];
  if (clinical) modules.push({ id: 'treatments', label: 'Hồ sơ điều trị' });
  if (billing) modules.push({ id: 'invoices', label: 'Hóa đơn' });
  if (role === 'admin') modules.push({ id: 'management', label: 'Quản lý' }, { id: 'stats', label: 'Thống kê' });
  const roleLabel = { receptionist: 'Lễ tân', doctor: 'Bác sĩ', admin: 'Quản trị viên' }[role];
  return <Screen>
    <PageHeader title="Nha khoa An Tâm" subtitle={`${roleLabel} · ${account?.patient.name ?? ''}`} />
    <View style={s.choices}>{modules.map(item => <Choice key={item.id} label={item.label} selected={module === item.id} onPress={() => setModule(item.id)} disabled={busy} />)}</View>
    {error && <Notice tone="error">{error}</Notice>}
    {!ready && <Card><ActivityIndicator color={colors.teal} /><Text style={s.muted}>Đang tải dữ liệu phòng khám…</Text></Card>}
    {ready && <>
      {module === 'appointments' && <AppointmentsPanel />}
      {module === 'treatments' && clinical && <TreatmentsPanel />}
      {module === 'invoices' && billing && <InvoicesPanel />}
      {module === 'management' && role === 'admin' && <AdminPanel />}
      {module === 'stats' && role === 'admin' && <StatsPanel />}
    </>}
    {!demo && <Button title="Tải lại dữ liệu" variant="secondary" onPress={() => void refresh()} disabled={busy || !ready} icon="refresh-outline" />}
    <Button title="Đăng xuất" variant="secondary" onPress={() => void logout()} disabled={busy || authBusy} icon="log-out-outline" />
  </Screen>;
}
