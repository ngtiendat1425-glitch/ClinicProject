package vn.antam.clinic;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.*;

@Service
public class DentalCatalogService {
    private final DentalRepository repository;
    private final CatalogService catalog;
    private final AuthService auth;
    public DentalCatalogService(DentalRepository repository,CatalogService catalog,AuthService auth,ObjectMapper mapper) throws Exception {
        this.repository=repository;this.catalog=catalog;this.auth=auth;
        for (Map<String,Object> doctor:catalog.doctors()) if (repository.jdbc().queryForObject("SELECT COUNT(*) FROM dental_doctors WHERE id=?",Integer.class,doctor.get("id"))==0) repository.jdbc().update("INSERT INTO dental_doctors(id,doctor_json) VALUES(?,?)",doctor.get("id"),repository.json().write(doctor));
        ClassPathResource resource=new ClassPathResource("catalog/services.json");
        if (resource.exists()) try(var in=resource.getInputStream()) {
            List<Map<String,Object>> items=mapper.readValue(in,new TypeReference<>(){});
            for (Map<String,Object> item:items) if (repository.jdbc().queryForObject("SELECT COUNT(*) FROM dental_services WHERE id=?",Integer.class,item.get("id"))==0) repository.insertService((String)item.get("id"),item);
        }
        // A rolling three month roster is persisted once per day/doctor/shift.
        LocalDate today=LocalDate.now(Inputs.VN);
        for (Map<String,Object> doctor:catalog.doctors()) for(int offset=0;offset<90;offset++) {
            LocalDate date=today.plusDays(offset); if(date.getDayOfWeek()==DayOfWeek.SUNDAY) continue;
            for (String[] shift:List.of(new String[]{"08:30","11:30"},new String[]{"13:30","16:30"})) {
                Integer count=repository.jdbc().queryForObject("SELECT COUNT(*) FROM work_schedules WHERE doctor_id=? AND work_date=? AND start_time=?",Integer.class,doctor.get("id"),date.toString(),shift[0]);
                if(count==0) repository.jdbc().update("INSERT INTO work_schedules(id,doctor_id,work_date,start_time,end_time) VALUES(?,?,?,?,?)",UUID.randomUUID().toString(),doctor.get("id"),date.toString(),shift[0],shift[1]);
            }
        }
    }
    public List<Map<String,Object>> services() { return repository.services(false); }
    public List<Map<String,Object>> staffServices(String actor) { auth.requireRole(actor,"admin");return repository.services(true); }
    @Transactional
    public Map<String,Object> saveService(String actor,String id,Map<String,Object> body) {
        auth.requireRole(actor,"admin");
        Map<String,Object> item=new LinkedHashMap<>();
        item.put("name",Inputs.text(body,"name",2,160)); item.put("category",Inputs.text(body,"category",2,80));
        item.put("price",integer(body,"price",0,1000000000)); item.put("durationMinutes",integer(body,"durationMinutes",5,240));
        if (((Number)item.get("durationMinutes")).intValue()%5!=0) throw ApiException.bad("Thời lượng dịch vụ phải là bội số của 5 phút.");
        if (body.containsKey("active") && !(body.get("active") instanceof Boolean)) throw ApiException.bad("Trạng thái dịch vụ không hợp lệ.");
        item.put("active",body.getOrDefault("active",true));
        if(id==null) { id=UUID.randomUUID().toString();repository.insertService(id,item); }
        else repository.updateService(id,item);
        return repository.service(id);
    }
    public List<Map<String,Object>> schedules(String actor) { auth.requireRole(actor,"admin");return repository.schedules(null,null); }
    @Transactional
    public Map<String,Object> addSchedule(String actor,Map<String,Object> body) {
        auth.requireRole(actor,"admin");String doctorId=Inputs.text(body,"doctorId",1,36);catalog.doctor(doctorId);repository.lockDoctor(doctorId);
        String date=Inputs.text(body,"date",10,10);Inputs.date(date);
        String from=Inputs.text(body,"startTime",5,5),to=Inputs.text(body,"endTime",5,5);
        int start=minutes(from),end=minutes(to);
        if(start>=end || start%5!=0 || end%5!=0) throw ApiException.bad("Ca làm việc cần giờ kết thúc sau giờ bắt đầu, theo bước 5 phút.");
        for(Map<String,Object> item:repository.schedules(doctorId,date)) if(start<minutes((String)item.get("endTime")) && end>minutes((String)item.get("startTime"))) throw new ApiException(409,"Ca làm việc bị trùng.");
        String id=UUID.randomUUID().toString();repository.jdbc().update("INSERT INTO work_schedules(id,doctor_id,work_date,start_time,end_time) VALUES(?,?,?,?,?)",id,doctorId,date,from,to);
        return Map.of("id",id,"doctorId",doctorId,"date",date,"startTime",from,"endTime",to);
    }
    @Transactional
    public Map<String,Object> updateDoctor(String actor,String id,Map<String,Object> body) {
        auth.requireRole(actor,"admin");Map<String,Object> doctor=new LinkedHashMap<>(catalog.doctor(id));
        for(String field:List.of("name","specialty","title","bio")) if(body.containsKey(field)) doctor.put(field,Inputs.text(body,field,2,field.equals("bio")?2000:160));
        if(body.containsKey("fee")) doctor.put("fee",integer(body,"fee",0,1000000000));
        if(body.containsKey("experience")) doctor.put("experience",integer(body,"experience",0,70));
        repository.jdbc().update("UPDATE dental_doctors SET doctor_json=? WHERE id=?",repository.json().write(doctor),id);
        return doctor;
    }
    static int minutes(String value) {
        if(!value.matches("([01]\\d|2[0-3]):[0-5]\\d")) throw ApiException.bad("Giờ cần theo định dạng HH:mm.");
        return Integer.parseInt(value.substring(0,2))*60+Integer.parseInt(value.substring(3));
    }
    static long integer(Map<String,Object> body,String field,long min,long max) {
        if(!(body.get(field) instanceof Number value) || !Double.isFinite(value.doubleValue()) || value.doubleValue()!=value.longValue() || value.longValue()<min || value.longValue()>max) throw ApiException.bad("Giá trị chưa hợp lệ: "+field);
        return value.longValue();
    }
}
