import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BookingReview } from '../../components/booking/BookingReview';
import { BookingSchedule } from '../../components/booking/BookingSchedule';
import { DentalServicePicker } from '../../components/booking/DentalServicePicker';
import { DoctorPortrait } from '../../components/DoctorPortrait';
import { Button, Card, colors, EmptyState, Field, Icon, Notice, PageHeader, Screen } from '../../components/ui';
import { bookingDays, formatMoney, getAvailableTimes, validateBooking } from '../../data/clinic';
import { useCatalog } from '../../state/CatalogProvider';
import { useNow } from '../../hooks/useNow';
import { useClinic } from '../../state/ClinicProvider';
import { useAvailableTimes } from '../../hooks/useAvailableTimes';

export default function BookingScreen() {
  const params = useLocalSearchParams<{ id: string; serviceId?: string; date?: string }>();
  const { getDoctor, isRemote, services, departments } = useCatalog();
  const doctor = getDoctor(Array.isArray(params.id) ? params.id[0] : params.id);
  const { patient, appointments, bookAppointment, ready } = useClinic();
  const categories = departments.filter(group => group.doctorIds.includes(doctor?.id ?? '')).map(group => group.id);
  const availableServices = services.filter(item => item.active && categories.includes(item.category));
  const [serviceId, setServiceId] = useState(params.serviceId ?? '');
  const selectedService = availableServices.find(item => item.id === serviceId) ?? availableServices[0];
  const days = useMemo(() => bookingDays(14), []);
  const [date, setDate] = useState(days.find((day) => day.date === params.date)?.date ?? days[0]?.date ?? '');
  const service = 'in-person' as const;
  const [time, setTime] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const clock = useNow();
  const submitted = useRef(false);
  const availability = useAvailableTimes(doctor?.id ?? '', date, service, appointments, clock, selectedService?.id);
  const slots = availability.slots;

  const selectedTime = slots.includes(time) ? time : '';
  const showingReview = reviewing && !!selectedTime;
  const slotUnavailable = !!time && !selectedTime;

  if (!doctor) {
    return <Screen><PageHeader title="Đặt lịch khám" back /><EmptyState icon="calendar-outline" title="Không tìm thấy bác sĩ" message="Hồ sơ này không còn khả dụng. Hãy chọn bác sĩ khác để đặt lịch." action={<Button title="Tìm bác sĩ" onPress={() => router.replace('/doctors')} />} /></Screen>;
  }

  const fee = selectedService?.price ?? doctor.fee;
  const duration = selectedService?.durationMinutes ?? doctor.durationMinutes;

  function review() {
    if (!selectedService) { setError('Bác sĩ chưa có dịch vụ đang hoạt động. Vui lòng chọn bác sĩ khác.'); return; }
    if (!date || !selectedTime) { setError('Bạn cần chọn ngày và khung giờ khám.'); return; }
    if (reason.trim().length < 5) { setError('Cuộn đến mục Tình trạng răng miệng và nhập ít nhất 5 ký tự.'); return; }
    const invalid = !isRemote && validateBooking({ doctorId: doctor!.id, service, serviceId: selectedService.id, date, time, reason }, appointments);
    if (invalid) { setError(invalid); return; }
    if (!isRemote && !getAvailableTimes(doctor!.id, date, service, appointments, clock, selectedService.id).includes(time)) {
      setTime(''); setError('Khung giờ này không còn khả dụng. Vui lòng chọn giờ khác.'); return;
    }
    setError('');
    setReviewing(true);
  }

  async function submit() {
    if (submitted.current || !doctor || !selectedService) return;
    submitted.current = true;
    setSubmitting(true);
    const result = await bookAppointment({ doctorId: doctor.id, service, serviceId: selectedService.id, date, time, reason: reason.trim() });
    if (!result.ok) {
      submitted.current = false;
      setSubmitting(false);
      setError(result.error);
      setReviewing(false);
      setTime('');
      return;
    }
    if (result.id) router.replace({ pathname: '/appointment/[id]', params: { id: result.id, success: '1' } });
    else router.replace('/appointments');
  }

  const bookingAction = <>
    {error || slotUnavailable ? <Notice tone="error">{error || 'Khung giờ vừa chọn không còn khả dụng. Vui lòng chọn giờ khác.'}</Notice> : null}
    <View style={styles.total}>
      <View style={styles.flex}><Text style={styles.meta}>Phí dịch vụ dự kiến</Text><Text style={styles.price}>{formatMoney(fee)}</Text></View>
      <Text style={styles.duration}>{duration} phút / buổi</Text>
    </View>
    <Button title={showingReview ? (isRemote ? 'Gửi yêu cầu đặt lịch' : 'Lưu lịch hẹn') : 'Tiếp tục'} icon={showingReview ? 'checkmark-circle-outline' : 'arrow-forward'}
      onPress={() => showingReview ? void submit() : review()} loading={submitting} disabled={!ready || submitting || availability.loading || !selectedService} />
  </>;
  return (
      <Screen footer={bookingAction}>
        <PageHeader title={showingReview ? 'Kiểm tra lịch hẹn' : 'Đặt lịch khám'} subtitle={showingReview ? 'Xem lại thông tin trước khi gửi yêu cầu' : 'Chọn thời gian phù hợp với bạn'} back />
        <View style={styles.progress}>
          <View style={styles.step}><View style={styles.stepCircle}><Text style={styles.stepNumber}>{showingReview ? '✓' : '1'}</Text></View><Text style={styles.stepLabel}>Thông tin khám</Text></View>
          <View style={styles.progressLine} />
          <View style={styles.step}><View style={[styles.stepCircle, !showingReview && styles.inactiveStep]}><Text style={[styles.stepNumber, !showingReview && styles.inactiveNumber]}>2</Text></View><Text style={[styles.stepLabel, !showingReview && styles.inactiveLabel]}>Xác nhận</Text></View>
        </View>

        <Card style={styles.doctorCard}>
          <DoctorPortrait doctor={doctor} size={48} />
          <View style={styles.flex}><Text style={styles.doctorName}>{doctor.title} {doctor.name}</Text><Text style={styles.doctorSpecialty}>{doctor.specialty}</Text></View>
        </Card>

        {showingReview ? (
          <BookingReview patientName={patient.name} service={service} serviceName={selectedService?.name} date={date} time={time} duration={duration} reason={reason} />
        ) : (
          <>
            <DentalServicePicker services={availableServices} value={selectedService?.id ?? ''} onChange={(value) => { setServiceId(value); setTime(''); setError(''); setReviewing(false); }} />
            {availability.error && <Notice tone="error">{availability.error}</Notice>}
            <BookingSchedule days={days} date={date} time={selectedTime} slots={slots} loading={availability.loading} failed={!!availability.error}
              onDateChange={(value) => { setDate(value); setTime(''); setError(''); setReviewing(false); }}
              onTimeChange={(value) => { setTime(value); setError(''); setReviewing(false); }} />

            <Card style={styles.section}>
              <View style={styles.patientHeading}><Icon name="person-outline" size={19} color={colors.teal} /><Text style={styles.sectionTitle}>Người khám</Text></View>
              <Text style={styles.patientName}>{patient.name}</Text><Text style={styles.meta}>{patient.phone || 'Chưa có số điện thoại'}</Text>
              <Pressable accessibilityRole="button" style={styles.editProfile} onPress={() => router.push('/profile-edit')}><Text style={styles.editLabel}>Cập nhật hồ sơ</Text><Icon name="chevron-forward" size={15} color={colors.teal} /></Pressable>
            </Card>
            <View style={styles.section}>
              <Field label="Tình trạng răng miệng *" placeholder="Ví dụ: ê buốt răng hàm, muốn kiểm tra và cạo vôi…" multiline numberOfLines={4} maxLength={1000} value={reason} onChangeText={(value) => { setReason(value); setError(''); }} style={styles.reasonInput} textAlignVertical="top" />
              <Text style={styles.counter}>{reason.length}/1000 ký tự</Text>
            </View>
          </>
        )}

        {showingReview ? <View style={styles.editButton}><Button title="Chỉnh sửa thông tin" variant="secondary" onPress={() => { setReviewing(false); setError(''); }} disabled={submitting} /></View> : null}
        {isRemote && <Text style={styles.footerNote}>Thanh toán tại phòng khám theo dịch vụ thực tế.</Text>}
      </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepCircle: { width: 25, height: 25, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  stepNumber: { fontSize: 13, color: colors.white, fontWeight: '800' },
  stepLabel: { fontSize: 12, fontWeight: '700', color: colors.primary },
  inactiveStep: { backgroundColor: colors.line }, inactiveNumber: { color: colors.muted }, inactiveLabel: { color: colors.muted },
  progressLine: { flex: 1, height: 1, backgroundColor: colors.line },
  doctorCard: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 10 },
  doctorName: { fontSize: 15, fontWeight: '800', color: colors.ink }, doctorSpecialty: { fontSize: 12, fontWeight: '600', color: colors.muted, marginTop: 4 },
  meta: { fontSize: 12, color: colors.muted, marginTop: 4, lineHeight: 18 },
  section: { marginBottom: 3 }, sectionTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  patientHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 }, patientName: { fontSize: 15, fontWeight: '700', color: colors.ink },
  editProfile: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: 44, gap: 4 }, editLabel: { fontSize: 12, fontWeight: '700', color: colors.teal },
  reasonInput: { minHeight: 114 }, counter: { color: colors.muted, fontSize: 12, textAlign: 'right', marginTop: 7 },
  total: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  price: { fontSize: 21, fontWeight: '800', color: colors.deep }, duration: { fontSize: 12, color: colors.muted, backgroundColor: colors.tint, padding: 8, borderRadius: 9 },
  editButton: { marginTop: 4 }, footerNote: { color: colors.muted, fontSize: 12, lineHeight: 19, textAlign: 'center' },
});
