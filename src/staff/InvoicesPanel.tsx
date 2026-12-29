import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, EmptyState, Notice } from '../components/ui';
import { formatMoney } from '../data/date';
import { useStaff } from './StaffProvider';
import type { InvoiceItem } from './types';
import { staffStyles as s } from './ui';

export function InvoicesPanel() {
  const { invoices, appointments, busy, createInvoice, getBillingLines, payInvoice } = useStaff();
  const [paymentId, setPaymentId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [preview, setPreview] = useState<{ id: string; lines: InvoiceItem[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const completed = appointments.filter(item => item.status === 'completed' && !invoices.some(invoice => invoice.appointmentId === item.id));
  async function create(id: string) {
    const result = await createInvoice(id);
    setFeedback(result.ok ? { ok: true, text: 'Đã lập hóa đơn theo các dịch vụ trong phiếu điều trị.' } : { ok: false, text: result.error });
    if (result.ok) setPreview(null);
  }
  async function showBilling(id: string) {
    setFeedback(null); setPreview(null); setLoading(true);
    try { setPreview({ id, lines: await getBillingLines(id) }); }
    catch (error) { setFeedback({ ok: false, text: error instanceof Error ? error.message : 'Chưa thể tải các dòng tính tiền.' }); }
    finally { setLoading(false); }
  }
  async function pay(id: string) {
    const result = await payInvoice(id);
    setFeedback(result.ok ? { ok: true, text: 'Đã ghi nhận thanh toán.' } : { ok: false, text: result.error });
    if (result.ok) setPaymentId(null);
  }
  return <>
    <Notice>Hóa đơn lấy dịch vụ đã thực hiện từ phiếu điều trị. Lễ tân chỉ xem thông tin thanh toán.</Notice>
    {feedback && <Notice tone={feedback.ok ? 'info' : 'error'}>{feedback.text}</Notice>}
    <Card>
      <Text style={s.title}>Lượt khám chờ lập hóa đơn</Text>
      {!completed.length && <Text style={s.muted}>Các lượt khám đã hoàn tất đều đã có hóa đơn, hoặc chưa có lượt khám.</Text>}
      {completed.map(item => <View key={item.id} style={s.editor}>
        <Text style={s.text}>{item.patientName} · {item.date}, {item.time}</Text>
        {preview?.id === item.id ? <>
          {preview.lines.map(line => <View key={line.serviceId} style={s.row}>
            <Text style={[s.text, { flex: 1 }]}>{line.name} × {line.quantity}</Text>
            <Text style={s.text}>{formatMoney(line.unitPrice * line.quantity)}</Text>
          </View>)}
          <Button title="Lập hóa đơn dịch vụ" onPress={() => void create(item.id)} disabled={busy} icon="receipt-outline" />
        </> : <Button title="Xem các dòng tính tiền" onPress={() => void showBilling(item.id)} disabled={busy || loading} variant="secondary" />}
      </View>)}
    </Card>
    <Text style={s.title}>Danh sách hóa đơn · {invoices.length}</Text>
    {!invoices.length && <EmptyState title="Chưa có hóa đơn" message="Hoàn tất lượt khám và lập hóa đơn để theo dõi thanh toán." icon="receipt-outline" />}
    {invoices.map(item => <Card key={item.id}>
      <View style={s.row}><Text style={s.title}>{item.patientName}</Text><Text style={s.text}>{item.status === 'paid' ? 'Đã thanh toán' : 'Chưa thanh toán'}</Text></View>
      <Text style={s.muted}>{item.id}</Text>
      {item.items.map((line, index) => <View key={`${line.serviceId}-${index}`} style={s.row}><Text style={[s.text, { flex: 1 }]}>{line.name} × {line.quantity}</Text><Text style={s.text}>{formatMoney(line.unitPrice * line.quantity)}</Text></View>)}
      <View style={s.row}><Text style={s.title}>Tổng cộng</Text><Text style={s.title}>{formatMoney(item.total)}</Text></View>
      {item.status === 'unpaid' && paymentId !== item.id && <Button title="Ghi nhận thanh toán" onPress={() => setPaymentId(item.id)} disabled={busy} />}
      {paymentId === item.id && <View style={s.editor}>
        <Notice>Xác nhận đã nhận đủ {formatMoney(item.total)} từ khách hàng.</Notice>
        <Button title="Xác nhận đã thu tiền" onPress={() => void pay(item.id)} loading={busy} />
        <Button title="Quay lại" variant="secondary" onPress={() => setPaymentId(null)} disabled={busy} />
      </View>}
    </Card>)}
  </>;
}
