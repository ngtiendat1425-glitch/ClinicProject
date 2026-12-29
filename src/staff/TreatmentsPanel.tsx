import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, EmptyState, Field, Notice } from '../components/ui';
import { formatDate, formatMoney } from '../data/date';
import { useStaff } from './StaffProvider';
import type { Treatment } from './types';
import { Choice, Fact, staffStyles as s } from './ui';

export function TreatmentsPanel() {
  const { appointments, treatments, services, busy, saveTreatment } = useStaff();
  const [appointmentId, setAppointmentId] = useState('');
  const [editingId, setEditingId] = useState<string | undefined>();
  const [diagnosis, setDiagnosis] = useState('');
  const [toothNumbers, setToothNumbers] = useState('');
  const [notes, setNotes] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const eligible = appointments.filter(item => item.status === 'confirmed' && !!item.checkedInAt && !treatments.some(record => record.appointmentId === item.id));
  async function submit() {
    const serviceQuantities = Object.fromEntries(serviceIds.map(id => [id, Number(quantities[id] ?? '1')]));
    const result = await saveTreatment({ appointmentId, diagnosis, toothNumbers, notes, followUp, serviceIds, serviceQuantities }, editingId);
    setFeedback(result.ok ? { ok: true, text: editingId ? 'Đã cập nhật phiếu điều trị.' : 'Đã lưu phiếu điều trị và hoàn tất lượt khám.' } : { ok: false, text: result.error });
    if (result.ok) clearForm();
  }
  function clearForm() {
    setEditingId(undefined); setAppointmentId(''); setDiagnosis(''); setToothNumbers(''); setNotes(''); setFollowUp(''); setServiceIds([]);
    setQuantities({});
  }
  function edit(item: Treatment) {
    setEditingId(item.id); setAppointmentId(item.appointmentId); setDiagnosis(item.diagnosis); setToothNumbers(item.toothNumbers); setNotes(item.notes); setFollowUp(item.followUp); setServiceIds(item.serviceIds); setFeedback(null);
    setQuantities(Object.fromEntries(Object.entries(item.serviceQuantities ?? {}).map(([id, quantity]) => [id, String(quantity)])));
  }
  return <>
    <Notice>Hồ sơ điều trị dành cho bác sĩ phụ trách và quản trị viên. Máy chủ ghi nhật ký truy cập và lưu hồ sơ.</Notice>
    {feedback && <Notice tone={feedback.ok ? 'info' : 'error'}>{feedback.text}</Notice>}
    <Card>
      <Text style={s.title}>{editingId ? 'Chỉnh sửa phiếu điều trị' : 'Ghi phiếu điều trị'}</Text>
      {!eligible.length && !editingId && <Text style={s.muted}>Chưa có bệnh nhân đã được tiếp đón và đang chờ khám.</Text>}
      {!editingId && <View style={s.choices}>{eligible.map(item => <Choice key={item.id} label={`${item.patientName} · ${item.time}, ${item.date}`} selected={appointmentId === item.id} onPress={() => setAppointmentId(item.id)} disabled={busy} />)}</View>}
      {!!editingId && <Notice>Đang sửa phiếu của {treatments.find(item => item.id === editingId)?.patientName}. Phiếu đã lập hóa đơn sẽ không thể sửa dịch vụ.</Notice>}
      {!!appointmentId && <>
        <Field label="Chẩn đoán" value={diagnosis} onChangeText={setDiagnosis} multiline maxLength={2000} editable={!busy} />
        <Field label="Số răng / vùng điều trị" value={toothNumbers} onChangeText={setToothNumbers} placeholder="Ví dụ: 16, 36 hoặc toàn hàm" maxLength={200} editable={!busy} />
        <Text style={s.text}>Dịch vụ đã thực hiện</Text>
        <View style={s.choices}>{services.filter(item => item.active || serviceIds.includes(item.id)).map(item => <Choice key={item.id} label={`${item.name} · ${formatMoney(item.price)}`} selected={serviceIds.includes(item.id)} onPress={() => setServiceIds(current => current.includes(item.id) ? current.filter(id => id !== item.id) : [...current, item.id])} disabled={busy} />)}</View>
        {serviceIds.map(id => <Field key={id} label={`Số lượng · ${services.find(item => item.id === id)?.name ?? id}`}
          value={quantities[id] ?? '1'} onChangeText={value => setQuantities(current => ({ ...current, [id]: value.replace(/\D/g, '') }))}
          keyboardType="numeric" maxLength={3} editable={!busy} />)}
        <Field label="Ghi chú điều trị" value={notes} onChangeText={setNotes} multiline maxLength={4000} editable={!busy} />
        <Field label="Chỉ định tái khám" value={followUp} onChangeText={setFollowUp} maxLength={500} placeholder="Ngày tái khám và hướng dẫn của bác sĩ" editable={!busy} />
        <Button title={editingId ? 'Lưu cập nhật phiếu' : 'Lưu phiếu và hoàn tất khám'} onPress={() => void submit()} loading={busy} icon="save-outline" />
        {!!editingId && <Button title="Đóng chỉnh sửa" variant="secondary" onPress={clearForm} disabled={busy} />}
      </>}
    </Card>
    <Text style={s.title}>Hồ sơ đã ghi · {treatments.length}</Text>
    {!treatments.length && <EmptyState title="Chưa có phiếu điều trị" message="Phiếu đã lưu sẽ xuất hiện tại đây." icon="document-text-outline" />}
    {treatments.map(item => <Card key={item.id}>
      <Text style={s.title}>{item.patientName}</Text>
      <Text style={s.muted}>{formatDate(item.createdAt.slice(0, 10))} · {item.id}</Text>
      <Fact label="Chẩn đoán" value={item.diagnosis} />
      <Fact label="Răng / vùng điều trị" value={item.toothNumbers || 'Chưa ghi'} />
      <Fact label="Dịch vụ đã thực hiện" value={item.serviceIds.map(id => `${services.find(service => service.id === id)?.name ?? id} × ${item.serviceQuantities?.[id] ?? 1}`).join(', ')} />
      {!!item.notes && <Fact label="Ghi chú" value={item.notes} />}
      {!!item.followUp && <Fact label="Tái khám" value={item.followUp} />}
      <Button title="Chỉnh sửa phiếu" variant="secondary" onPress={() => edit(item)} disabled={busy} />
    </Card>)}
  </>;
}
