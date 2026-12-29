import type { Appointment, Doctor } from '../data/types';

export type StaffRole = 'receptionist' | 'doctor' | 'admin';
export type DentalService = { id: string; name: string; category: string; price: number; durationMinutes: number; active: boolean };
export type StaffAppointment = Appointment & { patientId: string; patientName: string; patientPhone: string; serviceId?: string; checkedInAt?: string };
export type Treatment = {
  id: string; appointmentId: string; patientId: string; patientName: string; doctorId: string;
  diagnosis: string; toothNumbers: string; serviceIds: string[]; notes: string; followUp: string; createdAt: string;
  serviceQuantities?: Record<string, number>;
  billingItems?: InvoiceItem[];
};
export type TreatmentInput = Pick<Treatment, 'appointmentId' | 'diagnosis' | 'toothNumbers' | 'serviceIds' | 'serviceQuantities' | 'notes' | 'followUp'>;
export type InvoiceItem = { serviceId: string; name: string; quantity: number; unitPrice: number };
export type Invoice = { id: string; appointmentId: string; patientName: string; items: InvoiceItem[]; total: number; status: 'unpaid' | 'paid'; createdAt: string; paidAt?: string };
export type WorkSchedule = { id: string; doctorId: string; date: string; startTime: string; endTime: string };
export type ClinicStats = { visits: number; revenue: number; popularServices: { name: string; count: number }[]; pendingAppointments: number; unpaidInvoices: number };
export type StaffData = { appointments: StaffAppointment[]; treatments: Treatment[]; invoices: Invoice[]; services: DentalService[]; doctors: Doctor[]; schedules: WorkSchedule[]; stats: ClinicStats | null };
export type AppointmentAction = 'confirm' | 'cancel' | 'reschedule' | 'check-in';
