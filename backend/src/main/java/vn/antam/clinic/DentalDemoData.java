package vn.antam.clinic;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;

/** Explicit development-only fixture. Never overwrites existing clinic records. */
@Component
@Profile("dev")
@ConditionalOnProperty(name="clinic.demo-data",havingValue="true")
public class DentalDemoData implements ApplicationRunner {
    private final DentalRepository repository;
    private final DentalCatalogService dental;
    private final CatalogService catalog;
    private final StaffAccountsService accounts;
    private final PasswordEncoder passwords;
    private final String password;
    public DentalDemoData(DentalRepository repository,DentalCatalogService dental,CatalogService catalog,StaffAccountsService accounts,PasswordEncoder passwords,@Value("${clinic.demo-password:}") String password) { this.repository=repository;this.dental=dental;this.catalog=catalog;this.accounts=accounts;this.passwords=passwords;this.password=password; }
    @Transactional
    public void run(ApplicationArguments ignored) {
        if(password.length()<8 || password.getBytes(StandardCharsets.UTF_8).length>72) throw new IllegalArgumentException("Set CLINIC_DEMO_PASSWORD to 8+ characters (maximum 72 UTF-8 bytes) before opting in to demo data");
        if(repository.jdbc().queryForObject("SELECT COUNT(*) FROM patient_accounts WHERE email='patient001@demo.example.com'",Integer.class)>0) return;
        if(repository.jdbc().queryForObject("SELECT COUNT(*) FROM appointments",Integer.class)>0) throw new IllegalStateException("Demo seed requires a separate empty database; existing appointments are preserved");
        List<Map<String,Object>> services=dental.services();List<Map<String,Object>> doctors=catalog.doctors();
        if(services.size()!=30 || doctors.size()!=5) throw new IllegalStateException("Demo seed expects the packaged catalog of 5 doctors and 30 services");
        String hash=passwords.encode(password);List<String> patients=new ArrayList<>();Map<String,String> doctorAccounts=new HashMap<>();
        for(int i=0;i<300;i++) patients.add(accounts.create(String.format("Khách hàng mẫu %03d",i+1),String.format("090%07d",i+1),String.format("patient%03d@demo.example.com",i+1),hash,"patient",null));
        accounts.create("Lễ tân mẫu","0910000001","reception@demo.example.com",hash,"receptionist",null);
        accounts.create("Quản trị mẫu","0910000002","admin@demo.example.com",hash,"admin",null);
        for(int i=0;i<doctors.size();i++) {String doctorId=(String)doctors.get(i).get("id");doctorAccounts.put(doctorId,accounts.create((String)doctors.get(i).get("name"),String.format("092%07d",i+1),"doctor"+(i+1)+"@demo.example.com",hash,"doctor",doctorId));}
        LocalDate today=LocalDate.now(Inputs.VN);String createdAt=Instant.now().toString();String[] times={"08:30","10:00","13:30","15:00"};
        for(int i=0;i<800;i++) {
            boolean completed=i<400;boolean confirmed=i>=400 && i<600;boolean pending=i>=600 && i<700;
            int group=completed?i:confirmed||pending?i-400:i-700;
            LocalDate base=completed?today.minusDays(60):confirmed||pending?today.plusDays(1):today.minusDays(25);
            LocalDate date=workDay(base,group/20);String time=times[(group/5)%4];Map<String,Object> doctor=doctors.get(group%5);
            List<Map<String,Object>> eligible=services.stream().filter(service->catalog.departments().stream().anyMatch(department->service.get("category").equals(department.get("id")) && department.get("doctorIds") instanceof List<?> ids && ids.contains(doctor.get("id")))).toList();
            Map<String,Object> service=eligible.get((i/5)%eligible.size());
            String doctorId=(String)doctor.get("id"),patientId=patients.get(i%300),id=UUID.randomUUID().toString();long start=AppointmentService.start(date.toString(),time),end=start+((Number)service.get("durationMinutes")).longValue()*60000L;Long hold=pending?System.currentTimeMillis()+30*60000L:null;
            String status=completed?"completed":confirmed?"confirmed":pending?"pending":"cancelled";
            Map<String,Object> item=new LinkedHashMap<>();item.put("id",id);item.put("doctorId",doctorId);item.put("patientId",patientId);item.put("patientName",String.format("Khách hàng mẫu %03d",i%300+1));item.put("patientPhone",String.format("090%07d",i%300+1));
            item.put("service","in-person");item.put("serviceId",service.get("id"));item.put("serviceName",service.get("name"));item.put("date",date.toString());item.put("time",time);item.put("durationMinutes",service.get("durationMinutes"));item.put("fee",service.get("price"));item.put("reason","Dữ liệu mô phỏng phục vụ đánh giá đồ án nha khoa.");item.put("status",status);item.put("createdAt",createdAt);
            if(start<System.currentTimeMillis()) item.put("createdAt",Instant.ofEpochMilli(start-2*86400000L).toString());
            if(hold!=null) item.put("holdExpiresAt",Instant.ofEpochMilli(hold).toString());if(completed) item.put("checkedInAt",Instant.ofEpochMilli(start-600000L).toString());if(status.equals("cancelled")) {item.put("cancelReason","Khách yêu cầu hủy lịch mẫu.");item.put("cancelledAt",createdAt);}
            repository.jdbc().update("INSERT INTO appointments(id,account_id,doctor_id,starts_at,ends_at,status,hold_expires_at,appointment_json) VALUES(?,?,?,?,?,?,?,?)",id,patientId,doctorId,start,end,status,hold,repository.json().write(item));
            if(confirmed||pending) repository.reserve(item,start,end);
            if(completed) {
                String treatmentId=UUID.randomUUID().toString(),invoiceId=UUID.randomUUID().toString();repository.jdbc().update("INSERT INTO treatments(id,appointment_id,doctor_id,diagnosis,tooth_numbers,notes,follow_up,created_at) VALUES(?,?,?,?,?,?,?,?)",treatmentId,id,doctorId,"Phiếu điều trị mô phỏng cho đồ án","", "Nội dung giả lập, không phải hồ sơ người bệnh thật.","Theo chỉ định của bác sĩ",Instant.ofEpochMilli(end).toString());
                repository.jdbc().update("INSERT INTO treatment_services(treatment_id,service_id) VALUES(?,?)",treatmentId,service.get("id"));repository.audit(doctorAccounts.get(doctorId),treatmentId,"seed");
                repository.jdbc().update("INSERT INTO invoices(id,appointment_id,status,created_at,paid_at) VALUES(?,?,?,?,?)",invoiceId,id,i%4==0?"unpaid":"paid",Instant.ofEpochMilli(end).toString(),i%4==0?null:Instant.ofEpochMilli(end+300000L).toString());
                repository.jdbc().update("INSERT INTO invoice_items(invoice_id,service_id,service_name,quantity,unit_price) VALUES(?,?,?,?,?)",invoiceId,service.get("id"),service.get("name"),1,service.get("price"));
            }
        }
    }
    private static LocalDate workDay(LocalDate base,int offset) { LocalDate date=base;while(date.getDayOfWeek()==DayOfWeek.SUNDAY)date=date.plusDays(1);for(int i=0;i<offset;i++){date=date.plusDays(1);if(date.getDayOfWeek()==DayOfWeek.SUNDAY)date=date.plusDays(1);}return date; }
}
