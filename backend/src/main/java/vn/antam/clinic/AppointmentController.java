package vn.antam.clinic;

import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import java.security.Principal;
import java.util.*;

@RestController
@RequestMapping("/api/v1")
public class AppointmentController {
    private final AppointmentService appointments;
    public AppointmentController(AppointmentService appointments) { this.appointments=appointments; }
    @GetMapping("/appointments") ResponseEntity<List<Map<String,Object>>> list(Principal actor) { return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(appointments.appointments(actor.getName())); }
    @PostMapping("/appointments") @ResponseStatus(HttpStatus.CREATED) Map<String,Object> book(Principal actor,@RequestBody Map<String,Object> body) { return appointments.book(actor.getName(),body); }
    @PostMapping("/appointments/{id}/cancel") Map<String,Object> cancel(Principal actor,@PathVariable String id,@RequestBody Map<String,Object> body) { return appointments.cancel(actor.getName(),id,body,false); }
    @GetMapping("/doctors/{id}/availability") List<String> availability(Principal actor,@PathVariable String id,@RequestParam String date,@RequestParam(defaultValue="in-person") String service,@RequestParam(required=false) String serviceId) { return appointments.availability(actor.getName(),id,date,service,serviceId); }
    @GetMapping("/notifications") List<Map<String,Object>> notifications(Principal actor) { return appointments.notifications(actor.getName()); }
    @PostMapping("/notifications/{id}/read") @ResponseStatus(HttpStatus.NO_CONTENT) void read(Principal actor,@PathVariable String id) { appointments.readNotifications(actor.getName(),id); }
    @PostMapping("/notifications/read-all") @ResponseStatus(HttpStatus.NO_CONTENT) void readAll(Principal actor) { appointments.readNotifications(actor.getName(),null); }
}
