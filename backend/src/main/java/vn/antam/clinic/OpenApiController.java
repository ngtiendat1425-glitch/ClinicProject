package vn.antam.clinic;

import org.springframework.web.bind.annotation.*;
import java.util.*;

/** A self-contained OpenAPI document; import /api/v1/openapi.json into Swagger Editor/Postman. */
@RestController
public class OpenApiController {
    @GetMapping("/api/v1/openapi.json")
    public Map<String,Object> document() {
        Map<String,Object> paths=new LinkedHashMap<>();
        endpoint(paths,"/auth/register","post","Đăng ký khách hàng",true,true);
        endpoint(paths,"/auth/login","post","Đăng nhập, nhận JWT HS256",true,true);
        endpoint(paths,"/auth/me","get","Tài khoản và vai trò hiện tại",false,false);
        endpoint(paths,"/auth/logout","post","Thu hồi phiên JWT",false,false);
        endpoint(paths,"/profile","put","Cập nhật hồ sơ cá nhân",false,true);
        for(String path:List.of("/doctors","/departments","/services")) endpoint(paths,path,"get","Danh mục phòng khám nha khoa",true,false);
        endpoint(paths,"/doctors/{id}/availability","get","Khung giờ trống theo ca, dịch vụ và thời lượng",false,false);
        endpoint(paths,"/appointments","get","Lịch hẹn của khách hàng, không chứa chẩn đoán",false,false);
        endpoint(paths,"/appointments","post","Đặt lịch nguyên tử, chống trùng bằng khóa và unique slot",false,true);
        endpoint(paths,"/appointments/{id}/cancel","post","Khách hàng hủy lịch của mình",false,true);
        endpoint(paths,"/notifications","get","Thông báo của tài khoản",false,false);
        endpoint(paths,"/notifications/{id}/read","post","Đánh dấu đã đọc",false,false);
        endpoint(paths,"/notifications/read-all","post","Đánh dấu tất cả đã đọc",false,false);
        endpoint(paths,"/staff/appointments","get","Lễ tân/quản trị xem lịch; bác sĩ chỉ xem lịch của mình",false,false);
        for(String action:List.of("confirm","check-in","cancel","reschedule")) endpoint(paths,"/staff/appointments/{id}/"+action,"post","Lễ tân/quản trị: "+action,false,Set.of("cancel","reschedule").contains(action));
        endpoint(paths,"/staff/treatments","get","Bác sĩ/quản trị đọc phiếu điều trị, có ghi nhật ký",false,false);
        endpoint(paths,"/staff/treatments","post","Bác sĩ phụ trách/quản trị ghi phiếu sau tiếp đón",false,true);
        endpoint(paths,"/staff/treatments/{id}","put","Cập nhật phiếu trước khi lập hóa đơn, có nhật ký",false,true);
        endpoint(paths,"/staff/invoices","get","Lễ tân/quản trị xem hóa đơn",false,false);
        endpoint(paths,"/staff/invoices","post","Lập hóa đơn từ dịch vụ thực hiện, giá tính tại máy chủ",false,true);
        endpoint(paths,"/staff/invoices/{id}/pay","post","Ghi nhận đã thanh toán, lặp lại không nhân doanh thu",false,false);
        endpoint(paths,"/staff/stats","get","Quản trị: lượt khám, doanh thu đã thu, dịch vụ phổ biến",false,false);
        endpoint(paths,"/staff/services","get","Quản trị xem cả dịch vụ đang ngừng",false,false);
        endpoint(paths,"/staff/services","post","Quản trị thêm dịch vụ",false,true);
        endpoint(paths,"/staff/services/{id}","put","Quản trị cập nhật giá, thời lượng, trạng thái",false,true);
        endpoint(paths,"/staff/doctors/{id}","put","Quản trị sửa hồ sơ bác sĩ",false,true);
        endpoint(paths,"/staff/schedules","get","Quản trị xem ca làm việc",false,false);
        endpoint(paths,"/staff/schedules","post","Quản trị thêm ca không trùng",false,true);
        endpoint(paths,"/staff/accounts","post","Quản trị cấp tài khoản nhân viên, bác sĩ gắn doctorId",false,true);
        endpoint(paths,"/staff/audit","get","Quản trị xem nhật ký truy cập/chỉnh sửa phiếu",false,false);
        return Map.of("openapi","3.1.0","info",Map.of("title","An Tâm Dental API","version","1.0.0","description","Ứng dụng nha khoa 4 vai trò. Thời gian lịch khám Asia/Ho_Chi_Minh. JWT được kiểm tra chữ ký, hạn, issuer, audience và trạng thái phiên máy chủ. Hồ sơ điều trị chỉ dành cho bác sĩ phụ trách và quản trị."),"servers",List.of(Map.of("url","/api/v1")),"security",List.of(Map.of("bearerAuth",List.of())),"components",Map.of("securitySchemes",Map.of("bearerAuth",Map.of("type","http","scheme","bearer","bearerFormat","JWT"))),"paths",paths);
    }
    @SuppressWarnings("unchecked")
    private void endpoint(Map<String,Object> paths,String path,String method,String summary,boolean publicAccess,boolean body) {
        Map<String,Object> operation=new LinkedHashMap<>();operation.put("summary",summary);operation.put("operationId",method+path.replaceAll("[^a-zA-Z0-9]","_"));
        if(publicAccess) operation.put("security",List.of());
        Map<String,Object> responses=new LinkedHashMap<>();responses.put(method.equals("post") && Set.of("/auth/register","/appointments","/staff/treatments","/staff/invoices","/staff/services","/staff/schedules","/staff/accounts").contains(path)?"201":"200",Map.of("description","Thành công"));
        responses.put("400",Map.of("description","Dữ liệu không hợp lệ"));if(!publicAccess) {responses.put("401",Map.of("description","Phiên không hợp lệ"));responses.put("403",Map.of("description","Không đủ quyền"));}responses.put("409",Map.of("description","Trùng khung giờ hoặc trạng thái đã thay đổi"));operation.put("responses",responses);
        List<Map<String,Object>> params=new ArrayList<>();
        if(path.contains("{id}")) params.add(Map.of("name","id","in","path","required",true,"schema",Map.of("type","string")));
        if(path.endsWith("/availability")) {params.add(Map.of("name","date","in","query","required",true,"schema",Map.of("type","string","format","date")));params.add(Map.of("name","service","in","query","schema",Map.of("type","string","enum",List.of("in-person"))));params.add(Map.of("name","serviceId","in","query","schema",Map.of("type","string")));}
        if(path.equals("/staff/appointments")) params.add(Map.of("name","date","in","query","schema",Map.of("type","string","format","date")));
        if(!params.isEmpty()) operation.put("parameters",params);
        if(body) operation.put("requestBody",Map.of("required",true,"content",Map.of("application/json",Map.of("schema",Map.of("type","object"),"example",example(path)))));
        Map<String,Object> item=(Map<String,Object>)paths.computeIfAbsent(path,ignored->new LinkedHashMap<>());item.put(method,operation);
    }
    private Map<String,Object> example(String path) {
        if(path.equals("/auth/login")) return Map.of("identifier","patient001@demo.example.com","password","<mật khẩu được cấp>");
        if(path.equals("/auth/register")) return Map.of("name","Khách hàng","phone","0901234567","email","customer@example.com","birthDate","1995-01-15","password","<8+ ký tự>","confirmPassword","<8+ ký tự>","acceptedTerms",true);
        if(path.equals("/appointments")) return Map.of("doctorId","1","service","in-person","serviceId","sv-01","date","2026-12-01","time","09:00","reason","Khám răng miệng định kỳ");
        if(path.endsWith("/cancel")) return Map.of("reason","Khách hàng có việc bận");
        if(path.endsWith("/reschedule")) return Map.of("date","2026-12-02","time","09:30");
        if(path.contains("/treatments")) return Map.of("appointmentId","<uuid>","diagnosis","Nhận định của bác sĩ","toothNumbers","16","serviceIds",List.of("sv-01"),"notes","Ghi nhận điều trị","followUp","2026-12-15");
        if(path.equals("/staff/invoices")) return Map.of("appointmentId","<uuid>");
        if(path.contains("/services")) return Map.of("name","Khám răng tổng quát","category","general","price",150000,"durationMinutes",30,"active",true);
        if(path.equals("/staff/schedules")) return Map.of("doctorId","1","date","2026-12-01","startTime","17:00","endTime","19:00");
        if(path.equals("/staff/accounts")) return Map.of("name","Bác sĩ mẫu","phone","0901234567","email","doctor@example.com","password","<8+ ký tự>","role","doctor","doctorId","1");
        return Map.of();
    }
}
