package vn.antam.clinic;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;

@Service
public class StaffAccountsService implements ApplicationRunner {
    private final DentalRepository repository;
    private final PasswordEncoder passwords;
    private final AuthService auth;
    private final CatalogService catalog;
    private final String bootstrapEmail;
    private final String bootstrapPassword;
    public StaffAccountsService(DentalRepository repository,PasswordEncoder passwords,AuthService auth,CatalogService catalog,@Value("${clinic.bootstrap-admin-email:}") String email,@Value("${clinic.bootstrap-admin-password:}") String password) {
        this.repository=repository;this.passwords=passwords;this.auth=auth;this.catalog=catalog;this.bootstrapEmail=email;this.bootstrapPassword=password;
    }
    public void run(ApplicationArguments ignored) {
        if(bootstrapEmail.isBlank() && bootstrapPassword.isBlank()) return;
        if(bootstrapEmail.isBlank() || bootstrapPassword.isBlank()) throw new IllegalArgumentException("Configure both CLINIC_ADMIN_EMAIL and CLINIC_ADMIN_PASSWORD");
        if(repository.jdbc().queryForObject("SELECT COUNT(*) FROM patient_accounts WHERE role='admin'",Integer.class)>0) return;
        validatePassword(bootstrapPassword);
        create("Quản trị Nha khoa An Tâm","0000000000",Inputs.email(bootstrapEmail),passwords.encode(bootstrapPassword),"admin",null);
    }
    @Transactional
    public Map<String,Object> createStaff(String actor,Map<String,Object> body) {
        auth.requireRole(actor,"admin");String role=Inputs.text(body,"role",3,20);
        if(!Set.of("receptionist","doctor","admin").contains(role)) throw ApiException.bad("Vai trò nhân viên chưa hợp lệ.");
        if(!(body.get("password") instanceof String password)) throw ApiException.bad("Vui lòng nhập mật khẩu.");validatePassword(password);
        String doctorId="doctor".equals(role)?Inputs.text(body,"doctorId",1,36):null;
        if(doctorId!=null) catalog.doctor(doctorId);
        String id=create(Inputs.text(body,"name",2,80),Inputs.phone(Inputs.text(body,"phone",10,25)),Inputs.email(Inputs.text(body,"email",3,254)),passwords.encode(password),role,doctorId);
        return auth.account(id);
    }
    String create(String name,String phone,String email,String hash,String role,String doctorId) {
        String id=UUID.randomUUID().toString();Map<String,Object> patient=Map.of("name",name,"phone",phone,"email",email,"birthDate","1990-01-01","gender","Chưa cung cấp","address","Thái Nguyên","allergies","Chưa khai báo");
        repository.jdbc().update("INSERT INTO patient_accounts(id,phone,email,password_hash,patient_json,created_at,role,doctor_id) VALUES(?,?,?,?,?,?,?,?)",id,phone,email,hash,repository.json().write(patient),Instant.now().toString(),role,doctorId);return id;
    }
    private static void validatePassword(String password) { if(password.length()<8 || password.getBytes(StandardCharsets.UTF_8).length>72) throw ApiException.bad("Mật khẩu cần ít nhất 8 ký tự và tối đa 72 byte UTF-8."); }
}
