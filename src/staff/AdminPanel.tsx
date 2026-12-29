import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Field, Notice } from '../components/ui';
import { appointmentStart, dateKey, formatMoney } from '../data/date';
import { departments } from '../data/departments';
import type { Doctor } from '../data/types';
import { useNow } from '../hooks/useNow';
import { useStaff } from './StaffProvider';
import type { DentalService } from './types';
import { Choice, staffStyles as s } from './ui';

const blankService = { name: '', category: 'general', price: '', durationMinutes: '30', active: true };
const blankDoctor: Doctor = { id: '', name: '', title: 'BS.', specialty: '', fee: 0, experience: 0,
  initials: '', color: '#087E70', rating: 0, reviewCount: 0, bio: '', education: [], languages: [], durationMinutes: 30, departmentIds: [] };
export function AdminPanel() {
  const { services, doctors, schedules, busy, saveService, saveSchedule, removeSchedule, saveDoctor } = useStaff();
  const now = useNow();
  const [section, setSection] = useState<'services' | 'doctors' | 'schedules'>('services');
  const [serviceId, setServiceId] = useState<string | undefined>();
  const [form, setForm] = useState(blankService);
  const [editing, setEditing] = useState(false);
  const [doctorId, setDoctorId] = useState(doctors[0]?.id ?? '1');
  const [date, setDate] = useState(() => dateKey(new Date(now)));
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('11:30');
  const [scheduleId, setScheduleId] = useState<string | undefined>();
  const [removingId, setRemovingId] = useState<string | undefined>();
  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const visibleSchedules = schedules.filter(item => item.doctorId === doctorId && item.date === date);

  function editService(item?: DentalService) {
    setServiceId(item?.id); setForm(item ? { name: item.name, category: item.category, price: String(item.price), durationMinutes: String(item.durationMinutes), active: item.active } : blankService); setEditing(true); setFeedback(null);
  }
  async function submitService() {
    const result = await saveService({ ...form, price: Number(form.price), durationMinutes: Number(form.durationMinutes) }, serviceId);
    setFeedback(result.ok ? { ok: true, text: 'Đã lưu dịch vụ và bảng giá.' } : { ok: false, text: result.error });
    if (result.ok) setEditing(false);
  }
  async function submitSchedule() {
    const result = await saveSchedule({ doctorId, date, startTime, endTime }, scheduleId);
    setFeedback(result.ok ? { ok: true, text: scheduleId ? 'Đã cập nhật ca làm việc.' : 'Đã thêm ca làm việc.' } : { ok: false, text: result.error });
    if (result.ok) setScheduleId(undefined);
  }
  async function confirmRemove(id: string) {
    const result = await removeSchedule(id);
    setFeedback(result.ok ? { ok: true, text: 'Đã gỡ ca làm việc.' } : { ok: false, text: result.error });
    if (result.ok) {
      setRemovingId(undefined);
      if (scheduleId === id) setScheduleId(undefined);
    }
  }
  async function submitDoctor() {
    if (!doctor || doctor.name.trim().length < 2 || doctor.title.trim().length < 2 || doctor.specialty.trim().length < 2
      || !doctor.departmentIds?.length || !Number.isSafeInteger(doctor.fee) || doctor.fee < 0 || doctor.fee > 1_000_000_000) {
      setFeedback({ ok: false, text: 'Kiểm tra họ tên, chức danh, chuyên môn, phí khám và chọn ít nhất một nhóm dịch vụ.' }); return;
    }
    const result = await saveDoctor(doctor);
    setFeedback(result.ok ? { ok: true, text: 'Đã lưu thông tin bác sĩ.' } : { ok: false, text: result.error });
    if (result.ok) setDoctor(null);
  }
  return <>
    <View style={s.choices}>{([['services', 'Dịch vụ, bảng giá'], ['doctors', 'Bác sĩ'], ['schedules', 'Lịch làm việc']] as const).map(([value, label]) => <Choice key={value} label={label} selected={section === value} onPress={() => { setSection(value); setFeedback(null); }} />)}</View>
    {feedback && <Notice tone={feedback.ok ? 'info' : 'error'}>{feedback.text}</Notice>}
    {section === 'services' && <>
      <Button title="Thêm dịch vụ nha khoa" onPress={() => editService()} icon="add-outline" disabled={busy} />
      {editing && <Card>
        <Text style={s.title}>{serviceId ? 'Chỉnh sửa dịch vụ' : 'Dịch vụ mới'}</Text>
        <Field label="Tên dịch vụ" value={form.name} onChangeText={name => setForm(current => ({ ...current, name }))} maxLength={150} editable={!busy} />
        <Text style={s.text}>Nhóm dịch vụ</Text>
        <View style={s.choices}>{departments.map(item => <Choice key={item.id} label={item.name} selected={form.category === item.id} onPress={() => setForm(current => ({ ...current, category: item.id }))} disabled={busy} />)}</View>
        <Field label="Đơn giá (đồng)" value={form.price} onChangeText={price => setForm(current => ({ ...current, price }))} keyboardType="numeric" maxLength={10} editable={!busy} />
        <Field label="Thời lượng (phút)" value={form.durationMinutes} onChangeText={durationMinutes => setForm(current => ({ ...current, durationMinutes }))} keyboardType="numeric" maxLength={3} editable={!busy} />
        <Choice label={form.active ? 'Đang cung cấp' : 'Tạm ngưng cung cấp'} selected={form.active} onPress={() => setForm(current => ({ ...current, active: !current.active }))} disabled={busy} />
        <Button title="Lưu dịch vụ" onPress={() => void submitService()} loading={busy} />
        <Button title="Đóng chỉnh sửa" variant="secondary" onPress={() => setEditing(false)} disabled={busy} />
      </Card>}
      {services.map(item => <Card key={item.id}>
        <Text style={s.title}>{item.name}</Text><Text style={s.muted}>{departments.find(group => group.id === item.category)?.name ?? item.category} · {item.durationMinutes} phút · {item.active ? 'Đang cung cấp' : 'Tạm ngưng'}</Text>
        <Text style={s.text}>{formatMoney(item.price)}</Text><Button title="Chỉnh sửa" variant="secondary" onPress={() => editService(item)} disabled={busy} />
      </Card>)}
    </>}
    {section === 'doctors' && <>
      <Button title="Thêm bác sĩ" onPress={() => { setDoctor(blankDoctor); setFeedback(null); }} disabled={busy} icon="add-outline" />
      {doctor && <Card>
        <Text style={s.title}>{doctor.id ? 'Thông tin bác sĩ' : 'Bác sĩ mới'}</Text>
        <Field label="Họ tên" value={doctor.name} onChangeText={name => setDoctor(current => current && ({ ...current, name }))} maxLength={100} editable={!busy} />
        <Field label="Chức danh" value={doctor.title} onChangeText={title => setDoctor(current => current && ({ ...current, title }))} maxLength={50} editable={!busy} />
        <Field label="Chuyên môn nha khoa" value={doctor.specialty} onChangeText={specialty => setDoctor(current => current && ({ ...current, specialty }))} maxLength={100} editable={!busy} />
        <Field label="Giới thiệu" value={doctor.bio} onChangeText={bio => setDoctor(current => current && ({ ...current, bio }))} multiline maxLength={2000} editable={!busy} />
        <Field label="Phí khám (đồng)" value={String(doctor.fee)} onChangeText={fee => setDoctor(current => current && ({ ...current, fee: Number(fee) }))} keyboardType="numeric" maxLength={10} editable={!busy} />
        <Text style={s.text}>Nhóm dịch vụ phụ trách</Text>
        <View style={s.choices}>{departments.map(group => <Choice key={group.id} label={group.name} selected={doctor.departmentIds?.includes(group.id) ?? false} disabled={busy}
          onPress={() => setDoctor(current => {
            if (!current) return current;
            const selected = current.departmentIds ?? [];
            return { ...current, departmentIds: selected.includes(group.id) ? selected.filter(id => id !== group.id) : [...selected, group.id] };
          })} />)}</View>
        <Button title="Lưu bác sĩ" onPress={() => void submitDoctor()} loading={busy} /><Button title="Đóng chỉnh sửa" variant="secondary" onPress={() => setDoctor(null)} disabled={busy} />
      </Card>}
      {doctors.map(item => <Card key={item.id}><Text style={s.title}>{item.title} {item.name}</Text><Text style={s.muted}>{item.specialty} · {item.experience} năm kinh nghiệm</Text><Button title="Chỉnh sửa bác sĩ" variant="secondary" onPress={() => setDoctor({ ...item, departmentIds: item.departmentIds ?? departments.filter(group => group.doctorIds.includes(item.id)).map(group => group.id) })} disabled={busy} /></Card>)}
    </>}
    {section === 'schedules' && <>
      <Card>
        <Text style={s.title}>{scheduleId ? 'Chỉnh giờ làm việc' : 'Thêm ca làm việc'}</Text>
        <View style={s.choices}>{doctors.map(item => <Choice key={item.id} label={item.name} selected={doctorId === item.id} onPress={() => { setDoctorId(item.id); setRemovingId(undefined); }} disabled={busy || !!scheduleId} />)}</View>
        <Field label="Ngày làm việc (YYYY-MM-DD)" value={date} onChangeText={value => { setDate(value); setRemovingId(undefined); }} maxLength={10} editable={!busy && !scheduleId} />
        <Field label="Bắt đầu (HH:mm)" value={startTime} onChangeText={setStartTime} maxLength={5} editable={!busy} />
        <Field label="Kết thúc (HH:mm)" value={endTime} onChangeText={setEndTime} maxLength={5} editable={!busy} />
        <Button title="Lưu ca làm việc" onPress={() => void submitSchedule()} loading={busy} icon="calendar-outline" />
        {scheduleId && <Button title="Đóng chỉnh sửa" variant="secondary" onPress={() => setScheduleId(undefined)} disabled={busy} />}
      </Card>
      <Text style={s.title}>Ca của bác sĩ trong ngày đã chọn · {visibleSchedules.length}</Text>
      {!visibleSchedules.length && <Notice>Chưa có ca làm việc cho bác sĩ và ngày đã chọn. Thêm ca để bác sĩ có lịch nhận khách.</Notice>}
      {visibleSchedules.map(item => <Card key={item.id}>
        <Text style={s.text}>{doctors.find(value => value.id === item.doctorId)?.name ?? item.doctorId}</Text>
        <Text style={s.muted}>{item.date} · {item.startTime} – {item.endTime}</Text>
        {appointmentStart({ date: item.date, time: item.startTime }) > now && <>
          <Button title="Chỉnh giờ" variant="secondary" onPress={() => { setScheduleId(item.id); setStartTime(item.startTime); setEndTime(item.endTime); setRemovingId(undefined); setFeedback(null); }} disabled={busy} />
          {removingId === item.id ? <View style={s.editor}>
            <Notice>Gỡ ca {item.startTime} – {item.endTime} ngày {item.date}?</Notice>
            <Button title="Xác nhận gỡ ca" variant="danger" onPress={() => void confirmRemove(item.id)} disabled={busy} />
            <Button title="Quay lại" variant="secondary" onPress={() => setRemovingId(undefined)} disabled={busy} />
          </View> : <Button title="Gỡ ca" variant="secondary" onPress={() => setRemovingId(item.id)} disabled={busy} />}
        </>}
      </Card>)}
    </>}
  </>;
}
