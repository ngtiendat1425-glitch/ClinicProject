package vn.antam.clinic;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import java.util.*;

/** Persistence boundary shared by dental catalog, scheduling and staff workflows. */
@Repository
public class DentalRepository {
    private final JdbcTemplate jdbc;
    private final JsonStore json;
    public DentalRepository(JdbcTemplate jdbc,JsonStore json) { this.jdbc=jdbc;this.json=json; }
    public JdbcTemplate jdbc() { return jdbc; }
    public JsonStore json() { return json; }
    public List<Map<String,Object>> services(boolean includeInactive) {
        return jdbc.query("SELECT id,name,category,price,duration_minutes,active FROM dental_services"+(includeInactive?"":" WHERE active=TRUE")+" ORDER BY id",(row,index)->Map.<String,Object>of("id",row.getString(1),"name",row.getString(2),"category",row.getString(3),"price",row.getLong(4),"durationMinutes",row.getInt(5),"active",row.getBoolean(6)));
    }
    public Map<String,Object> service(String id) { return services(true).stream().filter(item->id.equals(item.get("id"))).findFirst().orElseThrow(ApiException::missing); }
    public void insertService(String id,Map<String,Object> item) { jdbc.update("INSERT INTO dental_services(id,name,category,price,duration_minutes,active) VALUES(?,?,?,?,?,?)",id,item.get("name"),item.get("category"),item.get("price"),item.get("durationMinutes"),item.getOrDefault("active",true)); }
    public void updateService(String id,Map<String,Object> item) {
        if (jdbc.update("UPDATE dental_services SET name=?,category=?,price=?,duration_minutes=?,active=? WHERE id=?",item.get("name"),item.get("category"),item.get("price"),item.get("durationMinutes"),item.get("active"),id)==0) throw ApiException.missing();
    }
    public List<Map<String,Object>> schedules(String doctorId,String date) {
        String sql="SELECT id,doctor_id,work_date,start_time,end_time FROM work_schedules WHERE 1=1";
        List<Object> args=new ArrayList<>();
        if (doctorId!=null) { sql+=" AND doctor_id=?";args.add(doctorId); }
        if (date!=null) { sql+=" AND work_date=?";args.add(date); }
        return jdbc.query(sql+" ORDER BY work_date,doctor_id,start_time",(row,index)->Map.<String,Object>of("id",row.getString(1),"doctorId",row.getString(2),"date",row.getString(3),"startTime",row.getString(4),"endTime",row.getString(5)),args.toArray());
    }
    public void lockDoctor(String doctorId) { if (jdbc.query("SELECT id FROM doctor_locks WHERE id=? FOR UPDATE",(row,index)->row.getString(1),doctorId).isEmpty()) throw ApiException.missing(); }
    public void lockPatient(String accountId) { if (jdbc.query("SELECT id FROM patient_accounts WHERE id=? FOR UPDATE",(row,index)->row.getString(1),accountId).isEmpty()) throw ApiException.missing(); }
    public Map<String,Object> appointment(String id) {
        return jdbc.query("SELECT a.appointment_json,a.account_id,p.patient_json FROM appointments a JOIN patient_accounts p ON p.id=a.account_id WHERE a.id=?",(row,index)->appointmentData(row.getString(1),row.getString(2),row.getString(3)),id).stream().findFirst().orElseThrow(ApiException::missing);
    }
    public Map<String,Object> lockedAppointment(String id) {
        return jdbc.query("SELECT a.appointment_json,a.account_id,p.patient_json FROM appointments a JOIN patient_accounts p ON p.id=a.account_id WHERE a.id=? FOR UPDATE",(row,index)->appointmentData(row.getString(1),row.getString(2),row.getString(3)),id).stream().findFirst().orElseThrow(ApiException::missing);
    }
    public void saveAppointment(Map<String,Object> appointment,long start,long end,Long hold) {
        jdbc.update("UPDATE appointments SET starts_at=?,ends_at=?,status=?,hold_expires_at=?,appointment_json=? WHERE id=?",start,end,appointment.get("status"),hold,json.write(appointment),appointment.get("id"));
    }
    public List<Map<String,Object>> appointments(String patientId,String doctorId,String date) {
        String sql="SELECT a.appointment_json,a.account_id,p.patient_json FROM appointments a JOIN patient_accounts p ON p.id=a.account_id WHERE 1=1"; List<Object> args=new ArrayList<>();
        if (patientId!=null) { sql+=" AND a.account_id=?";args.add(patientId); }
        if (doctorId!=null) { sql+=" AND a.doctor_id=?";args.add(doctorId); }
        if (date!=null) { long start=AppointmentService.start(date,"00:00");sql+=" AND a.starts_at>=? AND a.starts_at<?";args.add(start);args.add(start+86400000L); }
        return jdbc.query(sql+" ORDER BY a.starts_at DESC",(row,index)->appointmentData(row.getString(1),row.getString(2),row.getString(3)),args.toArray());
    }
    private Map<String,Object> appointmentData(String serialized,String patientId,String serializedPatient) { Map<String,Object> item=json.read(serialized),patient=json.read(serializedPatient);item.put("patientId",patientId);item.put("patientName",patient.get("name"));item.put("patientPhone",patient.get("phone"));return item; }
    public void reserve(Map<String,Object> appointment,long start,long end) {
        for(long tick=start;tick<end;tick+=5*60000L) jdbc.update("INSERT INTO appointment_slots(doctor_id,starts_at,appointment_id) VALUES(?,?,?)",appointment.get("doctorId"),tick,appointment.get("id"));
    }
    public void release(String appointmentId) { jdbc.update("DELETE FROM appointment_slots WHERE appointment_id=?",appointmentId); }
    public void audit(String actor,String treatmentId,String action) { jdbc.update("INSERT INTO record_audit(id,actor_id,treatment_id,action,occurred_at) VALUES(?,?,?,?,?)",UUID.randomUUID().toString(),actor,treatmentId,action,java.time.Instant.now().toString()); }
}
