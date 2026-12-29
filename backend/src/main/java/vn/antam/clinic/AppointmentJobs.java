package vn.antam.clinic;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import java.time.Instant;
import java.util.*;

@Component
public class AppointmentJobs {
    private final DentalRepository repository;
    private final AppointmentService appointments;
    private final CatalogService catalog;
    private final ObjectProvider<JavaMailSender> mail;
    private final TransactionTemplate transaction;
    private final String from;
    public AppointmentJobs(DentalRepository repository,AppointmentService appointments,CatalogService catalog,ObjectProvider<JavaMailSender> mail,PlatformTransactionManager manager,@Value("${clinic.mail-from:}") String from) { this.repository=repository;this.appointments=appointments;this.catalog=catalog;this.mail=mail;this.transaction=new TransactionTemplate(manager);this.from=from; }
    @Scheduled(fixedDelayString="${clinic.jobs-delay-ms:60000}",initialDelayString="${clinic.jobs-delay-ms:60000}")
    public void process() {
        for(Map<String,Object> doctor:catalog.doctors()) transaction.executeWithoutResult(ignored->{repository.lockDoctor((String)doctor.get("id"));appointments.expireDoctor((String)doctor.get("id"));});
        long now=System.currentTimeMillis();
        List<String> reminderIds=repository.jdbc().query("SELECT id FROM appointments WHERE status='confirmed' AND starts_at>? AND starts_at<=?",(row,index)->row.getString(1),now,now+24*60*60000L);
        for(String id:reminderIds) transaction.executeWithoutResult(ignored->{
            Map<String,Object> appointment=appointments.lockAppointment(id);
            if("confirmed".equals(appointment.get("status"))) appointments.queueEmail(appointment,"reminder","Nhắc lịch khám nha khoa trong 24 giờ","Bạn có lịch khám nha khoa lúc "+appointment.get("time")+", ngày "+appointment.get("date")+". Vui lòng đến trước giờ hẹn 10 phút.");
        });
        JavaMailSender sender=mail.getIfAvailable();if(sender==null || from.isBlank()) return;
        // Each row is locked while sending to prevent simultaneous workers sending the same message.
        List<String> ids=repository.jdbc().query("SELECT id FROM email_outbox WHERE sent_at IS NULL AND next_attempt_at<=? ORDER BY next_attempt_at LIMIT 30",(row,index)->row.getString(1),now);
        for(String id:ids) transaction.executeWithoutResult(ignored->{
            List<String> appointmentIds=repository.jdbc().query("SELECT appointment_id FROM email_outbox WHERE id=?",(row,index)->row.getString(1),id);
            if(appointmentIds.isEmpty()) return;
            // Keep lock order consistent with cancellation/rescheduling before locking the outbox row.
            Map<String,Object> appointment=appointments.lockAppointment(appointmentIds.getFirst());
            List<Map<String,Object>> rows=repository.jdbc().queryForList("SELECT recipient,subject,body,attempts,sent_at,appointment_id,kind FROM email_outbox WHERE id=? FOR UPDATE",id);
            if(rows.isEmpty() || rows.getFirst().get("sent_at")!=null) return;
            Map<String,Object> row=rows.getFirst();int attempts=((Number)row.get("attempts")).intValue();
            String status=(String)appointment.get("status");
            if(Set.of("cancelled","expired","completed").contains(status) || ("reminder".equals(row.get("kind")) && !"confirmed".equals(status))) { repository.jdbc().update("DELETE FROM email_outbox WHERE id=?",id);return; }
            try {
                SimpleMailMessage message=new SimpleMailMessage();message.setFrom(from);message.setTo((String)row.get("recipient"));message.setSubject((String)row.get("subject"));message.setText((String)row.get("body"));sender.send(message);
                repository.jdbc().update("UPDATE email_outbox SET sent_at=?,attempts=? WHERE id=?",Instant.now().toString(),attempts+1,id);
            } catch(RuntimeException error) {
                // Keep mail and patient contents out of logs; retry with bounded backoff.
                long delay=Math.min(3600000L,60000L*(1L<<Math.min(attempts,6)));
                repository.jdbc().update("UPDATE email_outbox SET attempts=?,next_attempt_at=? WHERE id=?",attempts+1,System.currentTimeMillis()+delay,id);
            }
        });
    }
}
