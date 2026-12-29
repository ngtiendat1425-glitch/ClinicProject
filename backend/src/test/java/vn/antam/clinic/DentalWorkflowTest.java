package vn.antam.clinic;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={
    "spring.datasource.url=jdbc:h2:mem:dental-workflows;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa","spring.datasource.password=","clinic.uploads-path=./target/test-dental-uploads",
    "clinic.demo-data=true","clinic.demo-password=DentalTest!123","clinic.jobs-delay-ms=3600000","server.address=127.0.0.1"
})
class DentalWorkflowTest {
    @Autowired TestRestTemplate http;
    @Autowired JdbcTemplate jdbc;
    @Autowired JsonStore json;
    @Autowired DentalRepository repository;
    @Autowired AppointmentJobs jobs;
    private static final String PASSWORD="DentalTest!123";

    @Test void fixturesMatchRequiredScaleAndSchemaRelationships() {
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM patient_accounts WHERE role='patient' AND email LIKE '%@demo.example.com'",Integer.class)).isEqualTo(300);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM dental_doctors",Integer.class)).isEqualTo(5);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM dental_services",Integer.class)).isEqualTo(30);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM appointments WHERE appointment_json LIKE '%Dữ liệu mô phỏng%'",Integer.class)).isEqualTo(800);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM treatments WHERE diagnosis='Phiếu điều trị mô phỏng cho đồ án'",Integer.class)).isEqualTo(400);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM invoices i JOIN treatments t ON t.appointment_id=i.appointment_id WHERE t.diagnosis='Phiếu điều trị mô phỏng cho đồ án'",Integer.class)).isEqualTo(400);
        assertThat(jdbc.queryForObject("SELECT MAX(work_date) FROM work_schedules",String.class)).isGreaterThanOrEqualTo(LocalDate.now(Inputs.VN).plusDays(88).toString());
        assertThat(http.getForEntity("/api/v1/services",JsonNode.class).getBody().size()).isEqualTo(30);
        assertThat(http.getForEntity("/api/v1/openapi.json",JsonNode.class).getBody().path("openapi").asText()).isEqualTo("3.1.0");
    }

    @Test void jwtSignatureRevocationAndServerRoleEnforcement() {
        String patient=login("patient290@demo.example.com");assertThat(patient.split("\\.")).hasSize(3);
        assertThat(get("/staff/treatments",patient).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        String receptionist=login("reception@demo.example.com");
        assertThat(get("/staff/treatments",receptionist).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(get("/staff/stats",receptionist).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        String doctor=login("doctor1@demo.example.com");
        assertThat(get("/staff/invoices",doctor).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        JsonNode own=get("/staff/appointments",doctor).getBody();assertThat(own.isArray()).isTrue();for(JsonNode appointment:own)assertThat(appointment.path("doctorId").asText()).isEqualTo("1");
        String[] parts=patient.split("\\.");String altered=parts[0]+"."+Base64.getUrlEncoder().withoutPadding().encodeToString("{\"sub\":\"admin\",\"role\":\"admin\"}".getBytes(java.nio.charset.StandardCharsets.UTF_8))+"."+parts[2];
        assertThat(get("/auth/me",altered).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(post("/auth/logout",patient,null).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(get("/auth/me",patient).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test void publicRegistrationCannotGrantStaffRoleAndPasswordsPreserveSpaces() {
        Map<String,Object> body=new LinkedHashMap<>(Map.of("name","Khách đăng ký thử","phone","0987654321","email","registration-test@example.com","birthDate","1998-01-01","password"," DentalTest!123 ","confirmPassword"," DentalTest!123 ","acceptedTerms",true));body.put("role","admin");
        var registered=http.postForEntity("/api/v1/auth/register",body,JsonNode.class);assertThat(registered.getStatusCode()).isEqualTo(HttpStatus.CREATED);assertThat(registered.getBody().path("account").path("role").asText()).isEqualTo("patient");
        var loggedIn=http.postForEntity("/api/v1/auth/login",Map.of("identifier","registration-test@example.com","password"," DentalTest!123 "),JsonNode.class);assertThat(loggedIn.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(get("/staff/stats",loggedIn.getBody().path("token").asText()).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test void remindersAreQueuedOnceAndExpiredHoldsReleaseReservedSegments() {
        String patient=login("patient276@demo.example.com"),reception=login("reception@demo.example.com");String date=futureDate(60);
        var booked=post("/appointments",patient,Map.of("doctorId","1","date",date,"time","08:30","service","in-person","serviceId","sv-01","reason","Kiểm thử tác vụ nhắc lịch"));assertThat(booked.getStatusCode()).isEqualTo(HttpStatus.CREATED);String id=booked.getBody().path("id").asText();
        Map<String,Object> appointment=repository.appointment(id);String expired=Instant.now().minusSeconds(60).toString();appointment.put("holdExpiresAt",expired);jdbc.update("UPDATE appointments SET hold_expires_at=?,appointment_json=? WHERE id=?",Instant.parse(expired).toEpochMilli(),json.write(appointment),id);
        jobs.process();assertThat(repository.appointment(id).get("status")).isEqualTo("expired");assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM appointment_slots WHERE appointment_id=?",Integer.class,id)).isZero();assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM email_outbox WHERE appointment_id=?",Integer.class,id)).isZero();
        String reminderId=fixtureAppointment();ZonedDateTime soon=Instant.now().plusSeconds(23*3600).atZone(Inputs.VN);String soonDate=soon.toLocalDate().toString(),soonTime=String.format("%02d:%02d",soon.getHour(),soon.getMinute());long start=AppointmentService.start(soonDate,soonTime);
        Map<String,Object> soonAppointment=repository.appointment(reminderId);soonAppointment.put("date",soonDate);soonAppointment.put("time",soonTime);soonAppointment.remove("checkedInAt");repository.saveAppointment(soonAppointment,start,start+1800000L,null);
        jobs.process();jobs.process();assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM email_outbox WHERE appointment_id=? AND kind='reminder'",Integer.class,reminderId)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM email_outbox WHERE appointment_id=? AND sent_at IS NOT NULL",Integer.class,reminderId)).isZero();
        assertThat(post("/staff/appointments/"+reminderId+"/cancel",reception,Map.of("reason","Hủy lịch nhắc kiểm thử")).getStatusCode()).isEqualTo(HttpStatus.OK);assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM email_outbox WHERE appointment_id=?",Integer.class,reminderId)).isZero();
    }

    @Test void concurrentBookingHasOnlyOneWinnerAndCancellationReleasesAllSegments() throws Exception {
        String first=login("patient280@demo.example.com"),second=login("patient281@demo.example.com");
        String date=futureDate(35);Map<String,Object> booking=Map.of("doctorId","1","date",date,"time","08:30","service","in-person","serviceId","sv-01","reason","Khám răng theo lịch hẹn");
        CountDownLatch ready=new CountDownLatch(2),start=new CountDownLatch(1);
        try(ExecutorService pool=Executors.newFixedThreadPool(2)) {
            List<Future<ResponseEntity<JsonNode>>> requests=new ArrayList<>();
            for(String token:List.of(first,second)) requests.add(pool.submit(()->{ready.countDown();assertThat(start.await(5,TimeUnit.SECONDS)).isTrue();return post("/appointments",token,booking);}));
            assertThat(ready.await(5,TimeUnit.SECONDS)).isTrue();start.countDown();
            List<ResponseEntity<JsonNode>> responses=List.of(requests.get(0).get(15,TimeUnit.SECONDS),requests.get(1).get(15,TimeUnit.SECONDS));
            assertThat(responses.stream().map(ResponseEntity::getStatusCode).toList()).containsExactlyInAnyOrder(HttpStatus.CREATED,HttpStatus.CONFLICT);
            String id=responses.stream().filter(response->response.getStatusCode()==HttpStatus.CREATED).findFirst().orElseThrow().getBody().path("id").asText();
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM appointment_slots WHERE appointment_id=?",Integer.class,id)).isEqualTo(6);
            String reception=login("reception@demo.example.com");assertThat(post("/staff/appointments/"+id+"/cancel",reception,Map.of("reason","Hủy lịch kiểm thử đồng thời")).getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM appointment_slots WHERE appointment_id=?",Integer.class,id)).isZero();
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM email_outbox WHERE appointment_id=? AND sent_at IS NULL",Integer.class,id)).isZero();
            assertThat(post("/appointments",first,booking).getStatusCode()).isEqualTo(HttpStatus.CREATED);
        }
        Map<String,Object> wrongService=new LinkedHashMap<>(booking);wrongService.put("time","10:00");wrongService.put("serviceId","sv-26");
        assertThat(post("/appointments",first,wrongService).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test void treatmentInvoiceAndAuditWorkflowProtectsClinicalDataAndPriceSnapshots() {
        String appointmentId=fixtureAppointment();String doctor=login("doctor1@demo.example.com"),otherDoctor=login("doctor2@demo.example.com"),reception=login("reception@demo.example.com"),admin=login("admin@demo.example.com");
        Map<String,Object> body=Map.of("appointmentId",appointmentId,"diagnosis","Nhận định kiểm thử riêng tư","toothNumbers","16","serviceIds",List.of("sv-01","sv-02"),"notes","Ghi chú kiểm thử","followUp","2026-12-15");
        assertThat(post("/staff/treatments",otherDoctor,body).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        var saved=post("/staff/treatments",doctor,body);assertThat(saved.getStatusCode()).isEqualTo(HttpStatus.CREATED);String treatmentId=saved.getBody().path("id").asText();
        assertThat(repository.appointment(appointmentId).get("status")).isEqualTo("completed");
        assertThat(post("/staff/treatments",doctor,body).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        int auditBefore=jdbc.queryForObject("SELECT COUNT(*) FROM record_audit WHERE actor_id=(SELECT id FROM patient_accounts WHERE email='doctor1@demo.example.com') AND action='view'",Integer.class);
        assertThat(get("/staff/treatments",doctor).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM record_audit WHERE actor_id=(SELECT id FROM patient_accounts WHERE email='doctor1@demo.example.com') AND action='view'",Integer.class)).isGreaterThan(auditBefore);
        var invoice=post("/staff/invoices",reception,Map.of("appointmentId",appointmentId,"total",1));assertThat(invoice.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(invoice.getBody().path("total").asLong()).isEqualTo(300000L);String invoiceId=invoice.getBody().path("id").asText();
        assertThat(post("/staff/invoices",reception,Map.of("appointmentId",appointmentId)).getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(put("/staff/treatments/"+treatmentId,doctor,body).getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        long revenue=get("/staff/stats",admin).getBody().path("revenue").asLong();
        assertThat(post("/staff/invoices/"+invoiceId+"/pay",reception,null).getBody().path("status").asText()).isEqualTo("paid");
        post("/staff/invoices/"+invoiceId+"/pay",reception,null);
        assertThat(get("/staff/stats",admin).getBody().path("revenue").asLong()).isEqualTo(revenue+300000L);
        String patient=login("patient299@demo.example.com");JsonNode history=get("/appointments",patient).getBody();
        for(JsonNode item:history) { assertThat(item.has("result")).isFalse();assertThat(item.has("diagnosis")).isFalse(); }
        assertThat(get("/staff/audit",admin).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test void rescheduleRetainsDurationSnapshotAndRejectsShiftOverflowAfterPriceCatalogChanges() {
        String patient=login("patient277@demo.example.com"),admin=login("admin@demo.example.com"),reception=login("reception@demo.example.com");
        String date=futureDate(50);var booked=post("/appointments",patient,Map.of("doctorId","2","date",date,"time","13:30","service","in-person","serviceId","sv-19","reason","Kiểm thử giữ thời lượng ban đầu"));assertThat(booked.getStatusCode()).isEqualTo(HttpStatus.CREATED);String id=booked.getBody().path("id").asText();
        // The appointment snapshot stays 90 minutes when the admin later shortens the service.
        Map<String,Object> service=repository.service("sv-19");int oldDuration=((Number)service.get("durationMinutes")).intValue();assertThat(oldDuration).isEqualTo(90);
        Map<String,Object> shortened=new LinkedHashMap<>(service);shortened.put("durationMinutes",30);
        try {
            assertThat(put("/staff/services/sv-19",admin,shortened).getStatusCode()).isEqualTo(HttpStatus.OK);
            var moved=post("/staff/appointments/"+id+"/reschedule",reception,Map.of("date",date,"time","16:00"));
            assertThat(moved.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
            var validMove=post("/staff/appointments/"+id+"/reschedule",reception,Map.of("date",date,"time","15:00"));assertThat(validMove.getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM email_outbox WHERE appointment_id=? AND sent_at IS NULL",Integer.class,id)).isEqualTo(1);
            assertThat(jdbc.queryForObject("SELECT body FROM email_outbox WHERE appointment_id=? AND kind='reschedule'",String.class,id)).contains("15:00");
        } finally { put("/staff/services/sv-19",admin,service); }
    }

    private String fixtureAppointment() {
        String id=UUID.randomUUID().toString(),patientId=jdbc.queryForObject("SELECT id FROM patient_accounts WHERE email='patient299@demo.example.com'",String.class);
        ZonedDateTime time=Instant.now().minusSeconds(5400).atZone(Inputs.VN);String date=time.toLocalDate().toString(),clock=String.format("%02d:%02d",time.getHour(),time.getMinute());long start=AppointmentService.start(date,clock);
        Map<String,Object> appointment=new LinkedHashMap<>();appointment.put("id",id);appointment.put("doctorId","1");appointment.put("patientId",patientId);appointment.put("patientName","Khách hàng mẫu 299");appointment.put("patientPhone","0900000299");appointment.put("service","in-person");appointment.put("serviceId","sv-01");appointment.put("date",date);appointment.put("time",clock);appointment.put("durationMinutes",30);appointment.put("fee",150000);appointment.put("reason","Hồ sơ kiểm thử");appointment.put("status","confirmed");appointment.put("createdAt",Instant.now().minusSeconds(86400).toString());appointment.put("checkedInAt",Instant.now().minusSeconds(6000).toString());appointment.put("result",Map.of("summary","Không được lộ","advice","Dữ liệu riêng tư"));
        jdbc.update("INSERT INTO appointments(id,account_id,doctor_id,starts_at,ends_at,status,appointment_json) VALUES(?,?,?,?,?,?,?)",id,patientId,"1",start,start+1800000L,"confirmed",json.write(appointment));return id;
    }
    private static String futureDate(int days) { LocalDate date=LocalDate.now(Inputs.VN).plusDays(days);if(date.getDayOfWeek()==DayOfWeek.SUNDAY)date=date.plusDays(1);return date.toString(); }
    private String login(String email) { var response=http.postForEntity("/api/v1/auth/login",Map.of("identifier",email,"password",PASSWORD),JsonNode.class);assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);return response.getBody().path("token").asText(); }
    private ResponseEntity<JsonNode> get(String path,String token) { return request(path,token,HttpMethod.GET,null); }
    private ResponseEntity<JsonNode> post(String path,String token,Map<String,Object> body) { return request(path,token,HttpMethod.POST,body); }
    private ResponseEntity<JsonNode> put(String path,String token,Map<String,Object> body) { return request(path,token,HttpMethod.PUT,body); }
    private ResponseEntity<JsonNode> request(String path,String token,HttpMethod method,Map<String,Object> body) {HttpHeaders headers=new HttpHeaders();headers.setBearerAuth(token);headers.setContentType(MediaType.APPLICATION_JSON);return http.exchange("/api/v1"+path,method,new HttpEntity<>(body,headers),JsonNode.class);}
}
