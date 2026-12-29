import { useState } from 'react';
import { Text, View } from 'react-native';
import { Badge, Button, Card, EmptyState, Field, Notice } from '../components/ui';
import { dateKey, formatDate, isValidDate } from '../data/date';
import { useStaff } from './StaffProvider';
import { Choice, Fact, staffStyles as s } from './ui';
import type { AppointmentAction, StaffAppointment } from './types';

export function AppointmentsPanel() {
  const { appointments, doctors, services, role, busy, changeAppointment } = useStaff();
  const [date, setDate] = useState(dateKey(new Date()));
  const [filter, setFilter] = useState('all');
  const [editor, setEditor] = useState<{ id: string; action: AppointmentAction } | null>(null);
  const [reason, setReason] = useState('');
  const [newDate, setNewDate] = useState(date);
  const [time, setTime] = useState('09:00');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const billing = role !== 'doctor';
  const visible = appointments.filter(item => item.date === date && (filter === 'all' || item.status === filter)).sort((a, b) => a.time.localeCompare(b.time));

  function open(item: StaffAppointment, action: AppointmentAction) {
    setEditor({ id: item.id, action }); setReason(''); setNewDate(item.date); setTime(item.time); setFeedback(null);
  }
  async function submit(id: string, action: AppointmentAction) {
    const result = await changeAppointment(id, action, action === 'cancel' ? { reason } : action === 'reschedule' ? { date: newDate, time } : {});
    setFeedback(result.ok ? { ok: true, text: 'Đã cập nhật lịch hẹn.' } : { ok: false, text: result.error });
    if (result.ok) setEditor(null);
  }
  return <>
    <Card>
      <Text style={s.title}>{billing ? 'Lịch hẹn và tiếp đón' : 'Lịch khám của tôi'}</Text>
      <Field label="Ngày xem lịch (YYYY-MM-DD)" value={date} onChangeText={setDate} autoCapitalize="none" maxLength={10} placeholder="2026-11-23" />
      <Button title="Hôm nay" variant="secondary" onPress={() => setDate(dateKey(new Date()))} />
      <View style={s.choices}>{[['all', 'Tất cả'], ['pending', 'Chờ xác nhận'], ['confirmed', 'Đã xác nhận'], ['completed', 'Đã khám'], ['cancelled', 'Đã hủy']].map(([value, label]) => <Choice key={value} label={label} selected={filter === value} onPress={() => setFilter(value)} />)}</View>
    </Card>
    {feedback && <Notice tone={feedback.ok ? 'info' : 'error'}>{feedback.text}</Notice>}
    {!isValidDate(date) ? <Notice tone="error">Ngày chưa hợp lệ. Nhập theo định dạng YYYY-MM-DD.</Notice> : <Text style={s.muted}>{formatDate(date)} · {visible.length} lịch hẹn</Text>}
    {isValidDate(date) && !visible.length && <EmptyState title="Chưa có lịch phù hợp" message="Chọn ngày hoặc trạng thái khác để xem lịch khám." icon="calendar-outline" />}
    {visible.map(item => <Card key={item.id}>
      <View style={s.row}><Text style={s.title}>{item.time} · {item.patientName}</Text><Badge status={item.status} /></View>
      <Fact label="Bác sĩ" value={doctors.find(doctor => doctor.id === item.doctorId)?.name ?? item.doctorId} />
      <Fact label="Dịch vụ" value={services.find(service => service.id === item.serviceId)?.name ?? 'Khám nha khoa'} />
      <Text style={s.muted}>{item.patientPhone} · {item.reason}</Text>
      {!!item.checkedInAt && <Notice>Đã tiếp đón bệnh nhân.</Notice>}
      {billing && ['pending', 'confirmed'].includes(item.status) && <>
        {item.status === 'pending' && <Button title="Xác nhận lịch" onPress={() => open(item, 'confirm')} disabled={busy} icon="checkmark-circle-outline" />}
        {item.status === 'confirmed' && !item.checkedInAt && <Button title="Tiếp đón khách" onPress={() => open(item, 'check-in')} disabled={busy} icon="person-add-outline" />}
        {!item.checkedInAt && <Button title="Đổi ngày, giờ" variant="secondary" onPress={() => open(item, 'reschedule')} disabled={busy} />}
        {!item.checkedInAt && <Button title="Hủy lịch" variant="danger" onPress={() => open(item, 'cancel')} disabled={busy} />}
      </>}
      {editor?.id === item.id && <View style={s.editor}>
        <Text style={s.title}>{editor.action === 'cancel' ? 'Xác nhận hủy lịch' : editor.action === 'reschedule' ? 'Chọn thời gian mới' : editor.action === 'confirm' ? 'Xác nhận lịch khám này?' : 'Xác nhận khách đã đến?'}</Text>
        {editor.action === 'cancel' && <Field label="Lý do hủy" value={reason} onChangeText={setReason} multiline maxLength={500} />}
        {editor.action === 'reschedule' && <><Field label="Ngày mới (YYYY-MM-DD)" value={newDate} onChangeText={setNewDate} maxLength={10} /><Field label="Giờ mới (HH:mm)" value={time} onChangeText={setTime} maxLength={5} /><Text style={s.muted}>Máy chủ kiểm tra lịch làm việc và khung giờ trống trước khi lưu.</Text></>}
        <Button title="Lưu thay đổi" onPress={() => void submit(item.id, editor.action)} loading={busy} />
        <Button title="Quay lại" variant="secondary" onPress={() => setEditor(null)} disabled={busy} />
      </View>}
    </Card>)}
  </>;
}
