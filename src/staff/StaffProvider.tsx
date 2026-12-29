import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../auth/context';
import { appointmentStart } from '../data/date';
import type { ActionResult, Doctor } from '../data/types';
import { apiConfigured, apiRequest } from '../services/api';
import { createStaffDemo } from './demo';
import { parseBillingLines, parseStaffAppointments, parseStaffDoctors, parseStaffInvoices, parseStaffSchedules, parseStaffServices, parseStaffStats, parseStaffTreatments } from './contracts';
import type { AppointmentAction, DentalService, InvoiceItem, StaffData, StaffRole, TreatmentInput, WorkSchedule } from './types';
import { invoiceItems, transitionAppointment, validateSchedule, validateService, validateTreatment } from './workflow';

type StaffContextValue = StaffData & {
  ready: boolean; busy: boolean; error: string | null; demo: boolean; role: StaffRole;
  refresh: () => Promise<void>;
  changeAppointment: (id: string, action: AppointmentAction, body?: Record<string, string>) => Promise<ActionResult>;
  saveTreatment: (input: TreatmentInput, id?: string) => Promise<ActionResult>;
  createInvoice: (appointmentId: string) => Promise<ActionResult>;
  getBillingLines: (appointmentId: string) => Promise<InvoiceItem[]>;
  payInvoice: (id: string) => Promise<ActionResult>;
  saveService: (input: Omit<DentalService, 'id'>, id?: string) => Promise<ActionResult>;
  saveDoctor: (doctor: Doctor) => Promise<ActionResult>;
  saveSchedule: (input: Omit<WorkSchedule, 'id'>, id?: string) => Promise<ActionResult>;
  removeSchedule: (id: string) => Promise<ActionResult>;
};
const StaffContext = createContext<StaffContextValue | null>(null);
const emptyData: StaffData = { appointments: [], treatments: [], invoices: [], services: [], doctors: [], schedules: [], stats: null };
const message = (error: unknown) => error instanceof Error ? error.message : 'Chưa thể hoàn tất thao tác. Vui lòng thử lại.';
const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function StaffProvider({ children }: { children: ReactNode }) {
  const { account, isDemo } = useAuth();
  const role: StaffRole = account?.role === 'admin' || account?.role === 'doctor' ? account.role : 'receptionist';
  const enabled = !!account && ['receptionist', 'doctor', 'admin'].includes(account.role ?? 'patient');
  const demo = isDemo || !apiConfigured;
  const clinical = role === 'doctor' || role === 'admin';
  const billing = role === 'receptionist' || role === 'admin';
  const [data, setData] = useState<StaffData>(() => enabled && demo ? createStaffDemo() : emptyData);
  const dataRef = useRef(data);
  const [ready, setReady] = useState(demo || !enabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const active = useRef(true);
  const sequence = useRef(0);
  const putData = useCallback((next: StaffData) => { dataRef.current = next; setData(next); }, []);

  const refresh = useCallback(async () => {
    if (!enabled || demo) return;
    const request = ++sequence.current;
    try {
      const [appointments, services, doctors, treatments, invoices, schedules, stats] = await Promise.all([
        apiRequest<unknown>('/staff/appointments'), apiRequest<unknown>(role === 'admin' ? '/staff/services' : '/services'), apiRequest<unknown>('/doctors'),
        clinical ? apiRequest<unknown>('/staff/treatments') : Promise.resolve([]),
        billing ? apiRequest<unknown>('/staff/invoices') : Promise.resolve([]),
        role === 'admin' ? apiRequest<unknown>('/staff/schedules') : Promise.resolve([]),
        role === 'admin' ? apiRequest<StaffData['stats']>('/staff/stats') : Promise.resolve(null),
      ]);
      const next: StaffData = { appointments: parseStaffAppointments(appointments), services: parseStaffServices(services), doctors: parseStaffDoctors(doctors), treatments: parseStaffTreatments(treatments), invoices: parseStaffInvoices(invoices), schedules: parseStaffSchedules(schedules), stats: parseStaffStats(stats) };
      if (active.current && sequence.current === request) { putData(next); setError(null); }
    } catch (failure) { if (active.current && sequence.current === request) setError(message(failure)); }
    finally { if (active.current && sequence.current === request) setReady(true); }
  }, [enabled, demo, role, clinical, billing, putData]);

  useEffect(() => {
    active.current = true;
    void Promise.resolve().then(refresh);
    return () => { active.current = false; sequence.current += 1; };
  }, [refresh]);

  const mutate = useCallback(async (allowed: boolean, remote: () => Promise<unknown>, local: (current: StaffData) => StaffData): Promise<ActionResult> => {
    if (!enabled || !allowed) return { ok: false, error: 'Vai trò của bạn không có quyền thực hiện thao tác này.' };
    if (!ready || busyRef.current) return { ok: false, error: 'Vui lòng đợi thao tác hiện tại hoàn tất.' };
    busyRef.current = true; setBusy(true); setError(null);
    try {
      if (demo) putData(local(dataRef.current));
      else { await remote(); await refresh(); }
      return { ok: true };
    } catch (failure) { const detail = message(failure); if (active.current) setError(detail); return { ok: false, error: detail }; }
    finally { busyRef.current = false; if (active.current) setBusy(false); }
  }, [enabled, ready, demo, putData, refresh]);

  const changeAppointment = useCallback((id: string, action: AppointmentAction, body: Record<string, string> = {}) => mutate(billing,
    () => apiRequest(`/staff/appointments/${encodeURIComponent(id)}/${action}`, { method: 'POST', body }),
    current => {
      const appointment = current.appointments.find(item => item.id === id);
      if (!appointment) throw new Error('Không tìm thấy lịch hẹn.');
      const saved = transitionAppointment(appointment, action, body, current.appointments);
      return { ...current, appointments: current.appointments.map(item => item.id === id ? saved : item) };
    }), [billing, mutate]);

  const saveTreatment = useCallback(async (input: TreatmentInput, id?: string): Promise<ActionResult> => {
    const invalid = validateTreatment(input);
    if (invalid) return { ok: false, error: invalid };
    return mutate(clinical, () => apiRequest(`/staff/treatments${id ? `/${encodeURIComponent(id)}` : ''}`, { method: id ? 'PUT' : 'POST', body: input }), current => {
      const appointment = current.appointments.find(item => item.id === input.appointmentId);
      if (!appointment || (!id && (appointment.status !== 'confirmed' || !appointment.checkedInAt))) throw new Error('Chỉ ghi phiếu cho lịch đã xác nhận và tiếp đón.');
      if (role === 'doctor' && appointment.doctorId !== (account?.doctorId ?? '1')) throw new Error('Bạn chỉ được ghi phiếu cho lịch khám của mình.');
      if (!id && current.treatments.some(item => item.appointmentId === input.appointmentId)) throw new Error('Lịch hẹn đã có phiếu điều trị.');
      if (id && current.invoices.some(item => item.appointmentId === input.appointmentId)) throw new Error('Phiếu đã lập hóa đơn, không thể thay đổi dịch vụ.');
      const previous = id ? current.treatments.find(item => item.id === id) : undefined;
      if (id && (!previous || previous.appointmentId !== input.appointmentId)) throw new Error('Không được thay lịch hẹn của phiếu điều trị.');
      const billingItems = invoiceItems(input.serviceIds, current.services, input.serviceQuantities).map(line => {
        const savedLine = previous?.billingItems?.find(item => item.serviceId === line.serviceId);
        return savedLine ? { ...savedLine, quantity: line.quantity } : line;
      });
      const saved = { ...input, billingItems, id: id ?? uid('treatment'), patientId: appointment.patientId, patientName: appointment.patientName, doctorId: appointment.doctorId, createdAt: previous?.createdAt ?? new Date().toISOString() };
      return { ...current, treatments: id ? current.treatments.map(item => item.id === id ? saved : item) : [saved, ...current.treatments], appointments: current.appointments.map(item => item.id === appointment.id ? { ...item, status: 'completed' as const } : item) };
    });
  }, [mutate, clinical, role, account?.doctorId]);

  const createInvoice = useCallback((appointmentId: string) => mutate(billing,
    () => apiRequest('/staff/invoices', { method: 'POST', body: { appointmentId } }), current => {
      if (current.invoices.some(item => item.appointmentId === appointmentId)) throw new Error('Lịch hẹn đã có hóa đơn.');
      const treatment = current.treatments.find(item => item.appointmentId === appointmentId);
      if (!treatment) throw new Error('Cần phiếu điều trị đã hoàn tất trước khi lập hóa đơn.');
      const items = treatment.billingItems ?? invoiceItems(treatment.serviceIds, current.services, treatment.serviceQuantities);
      const invoice = { id: uid('invoice'), appointmentId, patientName: treatment.patientName, items, total: items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0), status: 'unpaid' as const, createdAt: new Date().toISOString() };
      return { ...current, invoices: [invoice, ...current.invoices] };
    }), [mutate, billing]);

  const getBillingLines = useCallback(async (appointmentId: string) => {
    if (!billing) throw new Error('Tài khoản chưa có quyền xem các dòng tính tiền.');
    if (!demo) return parseBillingLines(await apiRequest<unknown>(`/staff/appointments/${encodeURIComponent(appointmentId)}/billing`));
    const current = dataRef.current;
    const treatment = current.treatments.find(item => item.appointmentId === appointmentId);
    if (!treatment) throw new Error('Chưa có phiếu điều trị.');
    return treatment.billingItems ?? invoiceItems(treatment.serviceIds, current.services, treatment.serviceQuantities);
  }, [billing, demo]);
  const payInvoice = useCallback((id: string) => mutate(billing,
    () => apiRequest(`/staff/invoices/${encodeURIComponent(id)}/pay`, { method: 'POST' }), current => {
      const invoice = current.invoices.find(item => item.id === id);
      if (!invoice || invoice.status === 'paid') throw new Error('Hóa đơn không tồn tại hoặc đã thanh toán.');
      return { ...current, invoices: current.invoices.map(item => item.id === id ? { ...item, status: 'paid' as const, paidAt: new Date().toISOString() } : item) };
    }), [mutate, billing]);

  const saveService = useCallback(async (input: Omit<DentalService, 'id'>, id?: string): Promise<ActionResult> => {
    const invalid = validateService(input); if (invalid) return { ok: false, error: invalid };
    return mutate(role === 'admin', () => apiRequest(`/staff/services${id ? `/${encodeURIComponent(id)}` : ''}`, { method: id ? 'PUT' : 'POST', body: input }), current => {
      const service = { ...input, id: id ?? uid('service') };
      return { ...current, services: id ? current.services.map(item => item.id === id ? service : item) : [...current.services, service] };
    });
  }, [mutate, role]);

  const saveDoctor = useCallback((doctor: Doctor) => mutate(role === 'admin',
    () => apiRequest(doctor.id ? `/staff/doctors/${encodeURIComponent(doctor.id)}` : '/staff/doctors', { method: doctor.id ? 'PUT' : 'POST', body: doctor }),
    current => ({ ...current, doctors: doctor.id ? current.doctors.map(item => item.id === doctor.id ? doctor : item)
      : [...current.doctors, { ...doctor, id: uid('doctor'), initials: doctor.name.trim().split(/\s+/).slice(-2).map(word => word[0]).join('') }] })), [mutate, role]);

  const saveSchedule = useCallback(async (input: Omit<WorkSchedule, 'id'>, id?: string): Promise<ActionResult> => {
    const invalid = validateSchedule(input); if (invalid) return { ok: false, error: invalid };
    return mutate(role === 'admin', () => apiRequest(id ? `/staff/schedules/${encodeURIComponent(id)}` : '/staff/schedules', { method: id ? 'PUT' : 'POST', body: input }), current => {
      if (current.schedules.some(item => item.id !== id && item.doctorId === input.doctorId && item.date === input.date && input.startTime < item.endTime && input.endTime > item.startTime)) throw new Error('Ca làm việc bị trùng với ca đã có.');
      if (id) {
        verifyDemoShift(current, id, input);
        return { ...current, schedules: current.schedules.map(item => item.id === id ? { ...input, id } : item) };
      }
      return { ...current, schedules: [{ ...input, id: uid('schedule') }, ...current.schedules] };
    });
  }, [mutate, role]);
  const removeSchedule = useCallback((id: string) => mutate(role === 'admin',
    () => apiRequest(`/staff/schedules/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    current => {
      verifyDemoShift(current, id);
      return { ...current, schedules: current.schedules.filter(item => item.id !== id) };
    }), [mutate, role]);

  const visibleAppointments = role === 'doctor' ? data.appointments.filter(item => item.doctorId === (account?.doctorId ?? '1')) : data.appointments;
  const visibleTreatments = !clinical ? [] : role === 'doctor' ? data.treatments.filter(item => item.doctorId === (account?.doctorId ?? '1')) : data.treatments;
  return <StaffContext.Provider value={{ ...data, appointments: visibleAppointments, treatments: visibleTreatments, invoices: billing ? data.invoices : [],
    ready, busy, error, demo, role, refresh, changeAppointment, saveTreatment, createInvoice, getBillingLines, payInvoice, saveService, saveDoctor, saveSchedule, removeSchedule }}>{children}</StaffContext.Provider>;
}

function verifyDemoShift(data: StaffData, id: string, next?: Omit<WorkSchedule, 'id'>) {
  const previous = data.schedules.find(item => item.id === id);
  if (!previous) throw new Error('Không tìm thấy ca làm việc.');
  const from = appointmentStart({ date: previous.date, time: previous.startTime });
  if (from <= Date.now()) throw new Error('Chỉ điều chỉnh được ca chưa bắt đầu.');
  const to = appointmentStart({ date: previous.date, time: previous.endTime });
  const nextFrom = next ? appointmentStart({ date: next.date, time: next.startTime }) : Infinity;
  const nextTo = next ? appointmentStart({ date: next.date, time: next.endTime }) : -Infinity;
  if (data.appointments.some(item => {
    if (item.doctorId !== previous.doctorId || !['confirmed', 'pending'].includes(item.status)) return false;
    const start = appointmentStart(item), end = start + item.durationMinutes * 60_000;
    return start < to && end > from && (start < nextFrom || end > nextTo);
  })) throw new Error('Ca có lịch cần điều phối trước khi thay đổi.');
}
export function useStaff() {
  const context = useContext(StaffContext);
  if (!context) throw new Error('useStaff requires StaffProvider');
  return context;
}
