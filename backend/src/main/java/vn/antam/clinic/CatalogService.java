package vn.antam.clinic;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import java.util.*;

@Service
public class CatalogService {
    private final List<Map<String,Object>> doctors;
    private final List<Map<String,Object>> departments;
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    public CatalogService(ObjectMapper mapper,JdbcTemplate jdbc) throws Exception {
        this.jdbc=jdbc;this.mapper=mapper;
        try(var in=new ClassPathResource("catalog/doctors.json").getInputStream()) { doctors=mapper.readValue(in,new TypeReference<>(){}); }
        try(var in=new ClassPathResource("catalog/departments.json").getInputStream()) { departments=mapper.readValue(in,new TypeReference<>(){}); }
        for (Map<String,Object> doctor:doctors) {
            String id=(String)doctor.get("id");
            if (jdbc.queryForObject("SELECT COUNT(*) FROM doctor_locks WHERE id=?",Integer.class,id)==0) jdbc.update("INSERT INTO doctor_locks(id) VALUES(?)",id);
        }
    }
    public List<Map<String,Object>> doctors() {
        List<Map<String,Object>> saved=jdbc.query("SELECT doctor_json FROM dental_doctors ORDER BY id",(row,index)->{
            try { return mapper.readValue(row.getString(1),new TypeReference<Map<String,Object>>(){}); }
            catch(Exception error) { throw new IllegalStateException("Cannot read doctor catalog",error); }
        });
        return saved.isEmpty()?doctors:saved;
    }
    public List<Map<String,Object>> departments() { return departments; }
    public Map<String,Object> doctor(String id) { return doctors().stream().filter(d->id.equals(d.get("id"))).findFirst().orElseThrow(ApiException::missing); }
}
