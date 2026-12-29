package vn.antam.clinic;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.*;

@Service
public class StaffService {
    private final DentalRepository repository;
    private final AppointmentService appointments;
    private final AuthService auth;
    public StaffService(DentalRepository repository,AppointmentService appointments,AuthService auth) { this.repository=repository;this.appointments=appointments;this.auth=auth; }
    @Transactional
    public List<Map<String,Object>> treatments(String actor) {
        auth.requireRole(actor,"doctor","admin");String doctorId="doctor".equals(auth.role(actor))?auth.doctorId(actor):null;
        if("doctor".equals(auth.role(actor)) && doctorId==null) throw new ApiException(403,"Tài khoản chưa được gắn với bác sĩ.");
        List<String> ids=doctorId==null?repository.jdbc().query("SELECT id FROM treatments ORDER BY created_at DESC",(row,index)->row.getString(1)):repository.jdbc().query("SELECT id FROM treatments WHERE doctor_id=? ORDER BY created_at DESC",(row,index)->row.getString(1),doctorId);
        List<Map<String,Object>> result=new ArrayList<>();
        for(String id:ids) { result.add(treatment(id));repository.audit(actor,id,"view"); }
        return result;
    }
    @Transactional
    public Map<String,Object> saveTreatment(String actor,String treatmentId,Map<String,Object> body) {
        auth.requireRole(actor,"doctor","admin");
        String appointmentId=Inputs.text(body,"appointmentId",1,36),diagnosis=Inputs.text(body,"diagnosis",3,2000),tooth=Inputs.optional(body,"toothNumbers",200),notes=Inputs.optional(body,"notes",4000),follow=Inputs.optional(body,"followUp",500);
        if(!(body.get("serviceIds") instanceof List<?> raw) || raw.isEmpty() || raw.size()>30 || raw.stream().anyMatch(value->!(value instanceof String))) throw ApiException.bad("Vui lòng chọn từ 1 đến 30 dịch vụ đã thực hiện.");
        List<String> serviceIds=raw.stream().map(String.class::cast).distinct().toList();for(String id:serviceIds) repository.service(id);
        Map<String,Object> appointment=appointments.lockAppointment(appointmentId);String doctorId=(String)appointment.get("doctorId");
        if("doctor".equals(auth.role(actor)) && !doctorId.equals(auth.doctorId(actor))) throw new ApiException(403,"Chỉ bác sĩ phụ trách được cập nhật hồ sơ này.");
        if(treatmentId==null) {
            if(!"confirmed".equals(appointment.get("status")) || !appointment.containsKey("checkedInAt")) throw ApiException.bad("Khách cần được xác nhận và tiếp đón trước khi ghi phiếu điều trị.");
            if(AppointmentService.start((String)appointment.get("date"),(String)appointment.get("time"))>System.currentTimeMillis()) throw ApiException.bad("Chưa đến thời gian khám của lịch hẹn.");
            treatmentId=UUID.randomUUID().toString();
            repository.jdbc().update("INSERT INTO treatments(id,appointment_id,doctor_id,diagnosis,tooth_numbers,notes,follow_up,created_at) VALUES(?,?,?,?,?,?,?,?)",treatmentId,appointmentId,doctorId,diagnosis,tooth,notes,follow,Instant.now().toString());
            appointment.put("status","completed");appointment.remove("holdExpiresAt");appointments.save(appointment);repository.release(appointmentId);
        } else {
            Map<String,Object> previous=treatment(treatmentId);
            if(!appointmentId.equals(previous.get("appointmentId"))) throw ApiException.bad("Không được thay lịch hẹn của phiếu điều trị.");
            if(repository.jdbc().queryForObject("SELECT COUNT(*) FROM invoices WHERE appointment_id=?",Integer.class,appointmentId)>0) throw new ApiException(409,"Phiếu đã lập hóa đơn, không thể thay đổi dịch vụ.");
            repository.jdbc().update("UPDATE treatments SET diagnosis=?,tooth_numbers=?,notes=?,follow_up=? WHERE id=?",diagnosis,tooth,notes,follow,treatmentId);
            repository.jdbc().update("DELETE FROM treatment_services WHERE treatment_id=?",treatmentId);
        }
        for(String id:serviceIds) repository.jdbc().update("INSERT INTO treatment_services(treatment_id,service_id) VALUES(?,?)",treatmentId,id);
        repository.audit(actor,treatmentId,"write");return treatment(treatmentId);
    }
    Map<String,Object> treatment(String id) {
        return repository.jdbc().query("SELECT id,appointment_id,doctor_id,diagnosis,tooth_numbers,notes,follow_up,created_at FROM treatments WHERE id=?",(row,index)->{
            Map<String,Object> item=new LinkedHashMap<>();String appointmentId=row.getString(2);Map<String,Object> appointment=repository.appointment(appointmentId);
            item.put("id",row.getString(1));item.put("appointmentId",appointmentId);item.put("doctorId",row.getString(3));item.put("patientId",appointment.get("patientId"));item.put("patientName",appointment.get("patientName"));
            item.put("diagnosis",row.getString(4));item.put("toothNumbers",row.getString(5));item.put("notes",row.getString(6));item.put("followUp",row.getString(7));item.put("createdAt",row.getString(8));
            item.put("serviceIds",repository.jdbc().query("SELECT service_id FROM treatment_services WHERE treatment_id=? ORDER BY service_id",(line,offset)->line.getString(1),id));return item;
        },id).stream().findFirst().orElseThrow(ApiException::missing);
    }
    public List<Map<String,Object>> invoices(String actor) {
        auth.requireRole(actor,"receptionist","admin");return repository.jdbc().query("SELECT id FROM invoices ORDER BY created_at DESC",(row,index)->row.getString(1)).stream().map(this::invoice).toList();
    }
    @Transactional
    public Map<String,Object> createInvoice(String actor,Map<String,Object> body) {
        auth.requireRole(actor,"receptionist","admin");String appointmentId=Inputs.text(body,"appointmentId",1,36);Map<String,Object> appointment=appointments.lockAppointment(appointmentId);
        if(!"completed".equals(appointment.get("status"))) throw ApiException.bad("Chỉ lập hóa đơn sau khi bác sĩ hoàn tất phiếu điều trị.");
        String treatmentId=repository.jdbc().query("SELECT id FROM treatments WHERE appointment_id=?",(row,index)->row.getString(1),appointmentId).stream().findFirst().orElseThrow(()->ApiException.bad("Chưa có phiếu điều trị."));
        String id=UUID.randomUUID().toString();repository.jdbc().update("INSERT INTO invoices(id,appointment_id,status,created_at) VALUES(?,?,?,?)",id,appointmentId,"unpaid",Instant.now().toString());
        for(String serviceId:repository.jdbc().query("SELECT service_id FROM treatment_services WHERE treatment_id=?",(row,index)->row.getString(1),treatmentId)) {
            Map<String,Object> service=repository.service(serviceId);repository.jdbc().update("INSERT INTO invoice_items(invoice_id,service_id,service_name,quantity,unit_price) VALUES(?,?,?,?,?)",id,serviceId,service.get("name"),1,service.get("price"));
        }
        return invoice(id);
    }
    @Transactional
    public Map<String,Object> payInvoice(String actor,String id) {
        auth.requireRole(actor,"receptionist","admin");
        List<String> states=repository.jdbc().query("SELECT status FROM invoices WHERE id=? FOR UPDATE",(row,index)->row.getString(1),id);if(states.isEmpty()) throw ApiException.missing();
        if("unpaid".equals(states.getFirst())) repository.jdbc().update("UPDATE invoices SET status='paid',paid_at=? WHERE id=?",Instant.now().toString(),id);
        return invoice(id);
    }
    Map<String,Object> invoice(String id) {
        return repository.jdbc().query("SELECT id,appointment_id,status,created_at,paid_at FROM invoices WHERE id=?",(row,index)->{
            Map<String,Object> item=new LinkedHashMap<>();Map<String,Object> appointment=repository.appointment(row.getString(2));
            List<Map<String,Object>> lines=repository.jdbc().query("SELECT service_id,service_name,quantity,unit_price FROM invoice_items WHERE invoice_id=? ORDER BY service_id",(line,offset)->Map.<String,Object>of("serviceId",line.getString(1),"name",line.getString(2),"quantity",line.getInt(3),"unitPrice",line.getLong(4)),id);
            item.put("id",row.getString(1));item.put("appointmentId",row.getString(2));item.put("patientName",appointment.get("patientName"));item.put("status",row.getString(3));item.put("createdAt",row.getString(4));
            if(row.getString(5)!=null) item.put("paidAt",row.getString(5));item.put("items",lines);item.put("total",lines.stream().mapToLong(line->((Number)line.get("quantity")).longValue()*((Number)line.get("unitPrice")).longValue()).sum());return item;
        },id).stream().findFirst().orElseThrow(ApiException::missing);
    }
    public Map<String,Object> stats(String actor) {
        auth.requireRole(actor,"admin");
        Long revenue=repository.jdbc().queryForObject("SELECT COALESCE(SUM(ii.quantity*ii.unit_price),0) FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id WHERE i.status='paid'",Long.class);
        List<Map<String,Object>> popular=repository.jdbc().query("SELECT ds.name,COUNT(*) AS usage_count FROM treatment_services ts JOIN dental_services ds ON ds.id=ts.service_id GROUP BY ds.id,ds.name ORDER BY usage_count DESC",(row,index)->Map.<String,Object>of("name",row.getString(1),"count",row.getLong(2)));
        return Map.of("visits",repository.jdbc().queryForObject("SELECT COUNT(*) FROM appointments WHERE status='completed'",Long.class),"revenue",revenue,"popularServices",popular,"pendingAppointments",repository.jdbc().queryForObject("SELECT COUNT(*) FROM appointments WHERE status='pending' AND hold_expires_at>?",Long.class,System.currentTimeMillis()),"unpaidInvoices",repository.jdbc().queryForObject("SELECT COUNT(*) FROM invoices WHERE status='unpaid'",Long.class));
    }
    public List<Map<String,Object>> audit(String actor) { auth.requireRole(actor,"admin");return repository.jdbc().query("SELECT id,actor_id,treatment_id,action,occurred_at FROM record_audit ORDER BY occurred_at DESC",(row,index)->Map.<String,Object>of("id",row.getString(1),"actorId",row.getString(2),"treatmentId",row.getString(3),"action",row.getString(4),"occurredAt",row.getString(5))); }
}
