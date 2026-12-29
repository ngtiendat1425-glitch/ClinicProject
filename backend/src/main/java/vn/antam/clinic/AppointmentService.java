package vn.antam.clinic;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Isolation;
import java.time.*;
import java.util.*;

@Service
public class AppointmentService {
    private final DentalRepository repository;
    private final DentalCatalogService dental;
    private final CatalogService catalog;
    private final AuthService auth;
    public AppointmentService(DentalRepository repository,DentalCatalogService dental,CatalogService catalog,AuthService auth) { this.repository=repository;this.dental=dental;this.catalog=catalog;this.auth=auth; }
    public List<Map<String,Object>> appointments(String actor) { auth.requireRole(actor,"patient");return repository.appointments(actor,null,null).stream().map(AppointmentService::withoutClinicalData).toList(); }
    public List<Map<String,Object>> staffAppointments(String actor,String date) {
        auth.requireRole(actor,"receptionist","doctor","admin");
        if(date!=null && !date.isBlank()) Inputs.date(date);else date=null;
        String doctorId="doctor".equals(auth.role(actor))?auth.doctorId(actor):null;
        if("doctor".equals(auth.role(actor)) && doctorId==null) throw new ApiException(403,"Tài khoản chưa được gắn với bác sĩ.");
        return repository.appointments(null,doctorId,date).stream().map(AppointmentService::withoutClinicalData).toList();
    }
    public List<String> availability(String actor,String doctorId,String date,String service,String serviceId) {
        return availableTimes(actor,doctorId,date,service,serviceId,null);
    }
    private List<String> availableTimes(String actor,String doctorId,String date,String service,String serviceId,Integer preservedDuration) {
        auth.requireRole(actor,"patient","receptionist","doctor","admin");
        Map<String,Object> doctor=catalog.doctor(doctorId);Map<String,Object> treatment=resolveService(serviceId);
        if(!"in-person".equals(service)) return List.of();
        if(!supportsService(doctorId,treatment)) return List.of();
        Inputs.date(date);int duration=preservedDuration==null?duration(doctor,treatment):preservedDuration;long now=System.currentTimeMillis();
        if(Inputs.date(date).isBefore(LocalDate.now(Inputs.VN)) || Inputs.date(date).isAfter(LocalDate.now(Inputs.VN).plusDays(90))) return List.of();
        List<String> result=new ArrayList<>();
        for(Map<String,Object> shift:repository.schedules(doctorId,date)) {
            int from=DentalCatalogService.minutes((String)shift.get("startTime")),to=DentalCatalogService.minutes((String)shift.get("endTime"));
            for(int minute=from;minute+duration<=to;minute+=30) {
                String time=String.format(Locale.ROOT,"%02d:%02d",minute/60,minute%60);long starts=start(date,time),ends=starts+duration*60000L;
                if(starts<=now) continue;
                Integer conflicts=repository.jdbc().queryForObject("SELECT COUNT(*) FROM appointments WHERE starts_at<? AND ends_at>? AND (doctor_id=? OR account_id=?) AND (status='confirmed' OR (status='pending' AND hold_expires_at>?))",Integer.class,ends,starts,doctorId,actor,now);
                if(conflicts==0) result.add(time);
            }
        }
        return result;
    }
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public Map<String,Object> book(String actor,Map<String,Object> body) {
        auth.requireRole(actor,"patient");
        String doctorId=Inputs.text(body,"doctorId",1,36),date=Inputs.text(body,"date",10,10),time=Inputs.text(body,"time",5,5),reason=Inputs.text(body,"reason",5,1000);
        String service=Inputs.text(body,"service",1,20);if(!"in-person".equals(service)) throw ApiException.bad("Phòng khám nha khoa chỉ nhận lịch khám trực tiếp.");
        String serviceId=Inputs.optional(body,"serviceId",36);
        Map<String,Object> doctor=catalog.doctor(doctorId),treatment=resolveService(serviceId);
        if(!supportsService(doctorId,treatment)) throw ApiException.bad("Dịch vụ không thuộc chuyên môn của bác sĩ đã chọn.");
        repository.lockDoctor(doctorId);repository.lockPatient(actor);expireDoctor(doctorId);
        if(!availability(actor,doctorId,date,service,serviceId).contains(time)) throw new ApiException(409,"Khung giờ đã được đặt hoặc nằm ngoài ca làm việc. Vui lòng chọn lại.");
        Map<String,Object> patient=patient(actor);String id=UUID.randomUUID().toString();long now=System.currentTimeMillis(),starts=start(date,time),ends=starts+duration(doctor,treatment)*60000L,hold=now+30*60000L;
        Map<String,Object> appointment=new LinkedHashMap<>();
        appointment.put("id",id);appointment.put("doctorId",doctorId);appointment.put("patientId",actor);appointment.put("patientName",patient.get("name"));appointment.put("patientPhone",patient.get("phone"));
        appointment.put("service",service);appointment.put("date",date);appointment.put("time",time);appointment.put("reason",reason);appointment.put("durationMinutes",duration(doctor,treatment));
        appointment.put("fee",treatment==null?doctor.get("fee"):treatment.get("price"));appointment.put("status","pending");appointment.put("createdAt",Instant.ofEpochMilli(now).toString());appointment.put("holdExpiresAt",Instant.ofEpochMilli(hold).toString());
        if(treatment!=null) {appointment.put("serviceId",serviceId);appointment.put("serviceName",treatment.get("name"));}
        repository.jdbc().update("INSERT INTO appointments(id,account_id,doctor_id,starts_at,ends_at,status,hold_expires_at,appointment_json) VALUES(?,?,?,?,?,?,?,?)",id,actor,doctorId,starts,ends,"pending",hold,repository.json().write(appointment));
        repository.reserve(appointment,starts,ends);
        notification(actor,id,"Đã gửi yêu cầu đặt lịch","Phòng khám sẽ xác nhận lịch khám nha khoa lúc "+time+", ngày "+date+".");
        queueEmail(appointment,"booking","Yêu cầu đặt lịch nha khoa","Phòng khám đã nhận yêu cầu đặt lịch lúc "+time+", ngày "+date+". Lịch đang chờ xác nhận.");
        return withoutClinicalData(appointment);
    }
    @Transactional
    public Map<String,Object> cancel(String actor,String id,Map<String,Object> body,boolean staff) {
        if(staff) auth.requireRole(actor,"receptionist","admin");else auth.requireRole(actor,"patient");
        String reason=Inputs.text(body,"reason",5,500);Map<String,Object> appointment=lockAppointment(id);
        if(!staff && !actor.equals(appointment.get("patientId"))) throw ApiException.missing();
        requireActive(appointment);
        if(!staff && start((String)appointment.get("date"),(String)appointment.get("time"))<=System.currentTimeMillis()) throw ApiException.bad("Đã đến giờ khám. Vui lòng liên hệ phòng khám.");
        appointment.put("status","cancelled");appointment.put("cancelReason",reason);appointment.put("cancelledAt",Instant.now().toString());appointment.remove("holdExpiresAt");save(appointment);repository.release(id);
        repository.jdbc().update("DELETE FROM email_outbox WHERE appointment_id=? AND sent_at IS NULL",id);
        notification((String)appointment.get("patientId"),id,"Lịch hẹn đã hủy","Lịch khám ngày "+appointment.get("date")+" đã được hủy.");
        return withoutClinicalData(appointment);
    }
    @Transactional
    public Map<String,Object> confirm(String actor,String id) {
        auth.requireRole(actor,"receptionist","admin");Map<String,Object> appointment=lockAppointment(id);requireActive(appointment);
        if(!"pending".equals(appointment.get("status"))) throw ApiException.bad("Chỉ xác nhận lịch đang chờ.");
        appointment.put("status","confirmed");appointment.remove("holdExpiresAt");save(appointment);
        notification((String)appointment.get("patientId"),id,"Lịch hẹn đã xác nhận","Hẹn bạn lúc "+appointment.get("time")+", ngày "+appointment.get("date")+" tại Nha khoa An Tâm.");
        queueEmail(appointment,"confirmation","Xác nhận lịch khám nha khoa","Lịch khám của bạn đã được xác nhận vào "+appointment.get("time")+", ngày "+appointment.get("date")+".");
        return withoutClinicalData(appointment);
    }
    @Transactional
    public Map<String,Object> checkIn(String actor,String id) {
        auth.requireRole(actor,"receptionist","admin");Map<String,Object> appointment=lockAppointment(id);
        if(!"confirmed".equals(appointment.get("status"))) throw ApiException.bad("Chỉ tiếp đón lịch đã xác nhận.");
        if(!LocalDate.now(Inputs.VN).toString().equals(appointment.get("date"))) throw ApiException.bad("Chỉ tiếp đón khách có lịch trong ngày hôm nay.");
        if(appointment.containsKey("checkedInAt")) return withoutClinicalData(appointment);
        appointment.put("checkedInAt",Instant.now().toString());save(appointment);return withoutClinicalData(appointment);
    }
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public Map<String,Object> reschedule(String actor,String id,Map<String,Object> body) {
        auth.requireRole(actor,"receptionist","admin");
        String date=Inputs.text(body,"date",10,10),time=Inputs.text(body,"time",5,5);Map<String,Object> appointment=lockAppointment(id);requireActive(appointment);
        if(appointment.containsKey("checkedInAt")) throw ApiException.bad("Khách đã được tiếp đón, không thể đổi lịch.");
        String doctorId=(String)appointment.get("doctorId"),patientId=(String)appointment.get("patientId");repository.lockPatient(patientId);
        long starts=start(date,time),ends=starts+((Number)appointment.get("durationMinutes")).longValue()*60000L;
        // Temporarily release this appointment inside the transaction, including patient overlap checks.
        repository.jdbc().update("UPDATE appointments SET status='rescheduling' WHERE id=?",id);repository.release(id);
        if(!availableTimes(patientId,doctorId,date,"in-person",(String)appointment.get("serviceId"),((Number)appointment.get("durationMinutes")).intValue()).contains(time)) throw new ApiException(409,"Khung giờ đã được đặt hoặc nằm ngoài ca làm việc.");
        appointment.put("date",date);appointment.put("time",time);appointment.put("status","confirmed");appointment.remove("holdExpiresAt");save(appointment);repository.reserve(appointment,starts,ends);
        // Replace pending messages with the current time, including confirmations queued while SMTP was offline.
        repository.jdbc().update("DELETE FROM email_outbox WHERE appointment_id=? AND (sent_at IS NULL OR kind IN ('reminder','reschedule'))",id);
        queueEmail(appointment,"reschedule","Xác nhận đổi lịch khám nha khoa","Lịch khám mới của bạn: "+time+", ngày "+date+" tại Nha khoa An Tâm.");
        notification(patientId,id,"Lịch hẹn đã thay đổi","Lịch khám mới: "+time+", ngày "+date+".");
        return withoutClinicalData(appointment);
    }
    public List<Map<String,Object>> notifications(String actor) { return repository.jdbc().query("SELECT notification_json FROM clinic_notifications WHERE account_id=? ORDER BY id DESC",(row,index)->repository.json().read(row.getString(1)),actor); }
    @Transactional
    public void readNotifications(String actor,String id) {
        for(Map<String,Object> item:notifications(actor)) if(id==null || id.equals(item.get("id"))) { item.put("read",true);repository.jdbc().update("UPDATE clinic_notifications SET notification_json=? WHERE id=? AND account_id=?",repository.json().write(item),item.get("id"),actor); }
    }
    Map<String,Object> lockAppointment(String id) {
        Map<String,Object> current=repository.appointment(id);String doctorId=(String)current.get("doctorId");repository.lockDoctor(doctorId);expireDoctor(doctorId);return repository.lockedAppointment(id);
    }
    void expireDoctor(String doctorId) {
        List<Map<String,Object>> expired=repository.jdbc().query("SELECT appointment_json FROM appointments WHERE doctor_id=? AND status='pending' AND hold_expires_at<=?",(row,index)->repository.json().read(row.getString(1)),doctorId,System.currentTimeMillis());
        for(Map<String,Object> appointment:expired) { appointment.put("status","expired");save(appointment);repository.release((String)appointment.get("id"));repository.jdbc().update("DELETE FROM email_outbox WHERE appointment_id=? AND sent_at IS NULL",appointment.get("id")); }
    }
    void requireActive(Map<String,Object> appointment) { if(!Set.of("pending","confirmed").contains(appointment.get("status"))) throw ApiException.bad("Lịch hẹn không còn hiệu lực."); }
    void save(Map<String,Object> appointment) {
        long starts=start((String)appointment.get("date"),(String)appointment.get("time"));
        Long hold="pending".equals(appointment.get("status"))?Instant.parse((String)appointment.get("holdExpiresAt")).toEpochMilli():null;
        repository.saveAppointment(appointment,starts,starts+((Number)appointment.get("durationMinutes")).longValue()*60000L,hold);
    }
    void notification(String patientId,String appointmentId,String title,String body) {
        String id=UUID.randomUUID().toString();Map<String,Object> item=Map.of("id",id,"appointmentId",appointmentId,"title",title,"body",body,"createdAt",Instant.now().toString(),"read",false);
        repository.jdbc().update("INSERT INTO clinic_notifications(id,account_id,notification_json) VALUES(?,?,?)",id,patientId,repository.json().write(item));
    }
    void queueEmail(Map<String,Object> appointment,String kind,String subject,String body) {
        String id=(String)appointment.get("id");
        if(repository.jdbc().queryForObject("SELECT COUNT(*) FROM email_outbox WHERE appointment_id=? AND kind=?",Integer.class,id,kind)>0) return;
        repository.jdbc().update("INSERT INTO email_outbox(id,appointment_id,kind,recipient,subject,body) VALUES(?,?,?,?,?,?)",UUID.randomUUID().toString(),id,kind,patient((String)appointment.get("patientId")).get("email"),subject,body);
    }
    @SuppressWarnings("unchecked") Map<String,Object> patient(String id) { return (Map<String,Object>)auth.account(id).get("patient"); }
    Map<String,Object> resolveService(String id) { if(id==null || id.isBlank()) return null;Map<String,Object> service=repository.service(id);if(!Boolean.TRUE.equals(service.get("active"))) throw ApiException.bad("Dịch vụ tạm ngừng nhận lịch.");return service; }
    private boolean supportsService(String doctorId,Map<String,Object> service) { return service==null || catalog.departments().stream().anyMatch(department->service.get("category").equals(department.get("id")) && department.get("doctorIds") instanceof List<?> ids && ids.contains(doctorId)); }
    static int duration(Map<String,Object> doctor,Map<String,Object> service) { return ((Number)(service==null?doctor.get("durationMinutes"):service.get("durationMinutes"))).intValue(); }
    static Map<String,Object> withoutClinicalData(Map<String,Object> source) { Map<String,Object> value=new LinkedHashMap<>(source);for(String key:List.of("result","diagnosis","notes","treatment","followUp")) value.remove(key);return value; }
    static long start(String date,String time) { Inputs.date(date);DentalCatalogService.minutes(time);return LocalDateTime.parse(date+"T"+time).atZone(Inputs.VN).toInstant().toEpochMilli(); }
}
