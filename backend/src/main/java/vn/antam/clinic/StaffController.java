package vn.antam.clinic;

import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import java.security.Principal;
import java.util.*;

@RestController
@RequestMapping("/api/v1")
public class StaffController {
    private final StaffService staff;
    private final AppointmentService appointments;
    private final DentalCatalogService dental;
    private final StaffAccountsService accounts;
    public StaffController(StaffService staff,AppointmentService appointments,DentalCatalogService dental,StaffAccountsService accounts) { this.staff=staff;this.appointments=appointments;this.dental=dental;this.accounts=accounts; }
    @PostMapping("/staff/accounts") @ResponseStatus(HttpStatus.CREATED) Map<String,Object> addStaff(Principal actor,@RequestBody Map<String,Object> body) { return accounts.createStaff(actor.getName(),body); }
    @GetMapping("/services") List<Map<String,Object>> services() { return dental.services(); }
    @GetMapping("/staff/services") List<Map<String,Object>> staffServices(Principal actor) { return dental.staffServices(actor.getName()); }
    @PostMapping("/staff/services") @ResponseStatus(HttpStatus.CREATED) Map<String,Object> addService(Principal actor,@RequestBody Map<String,Object> body) { return dental.saveService(actor.getName(),null,body); }
    @PutMapping("/staff/services/{id}") Map<String,Object> saveService(Principal actor,@PathVariable String id,@RequestBody Map<String,Object> body) { return dental.saveService(actor.getName(),id,body); }
    @PutMapping("/staff/doctors/{id}") Map<String,Object> saveDoctor(Principal actor,@PathVariable String id,@RequestBody Map<String,Object> body) { return dental.updateDoctor(actor.getName(),id,body); }
    @GetMapping("/staff/schedules") List<Map<String,Object>> schedules(Principal actor) { return dental.schedules(actor.getName()); }
    @PostMapping("/staff/schedules") @ResponseStatus(HttpStatus.CREATED) Map<String,Object> addSchedule(Principal actor,@RequestBody Map<String,Object> body) { return dental.addSchedule(actor.getName(),body); }
    @GetMapping("/staff/appointments") ResponseEntity<List<Map<String,Object>>> appointments(Principal actor,@RequestParam(required=false) String date) { return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(appointments.staffAppointments(actor.getName(),date)); }
    @PostMapping("/staff/appointments/{id}/confirm") Map<String,Object> confirm(Principal actor,@PathVariable String id) { return appointments.confirm(actor.getName(),id); }
    @PostMapping("/staff/appointments/{id}/check-in") Map<String,Object> checkIn(Principal actor,@PathVariable String id) { return appointments.checkIn(actor.getName(),id); }
    @PostMapping("/staff/appointments/{id}/cancel") Map<String,Object> cancel(Principal actor,@PathVariable String id,@RequestBody Map<String,Object> body) { return appointments.cancel(actor.getName(),id,body,true); }
    @PostMapping("/staff/appointments/{id}/reschedule") Map<String,Object> reschedule(Principal actor,@PathVariable String id,@RequestBody Map<String,Object> body) { return appointments.reschedule(actor.getName(),id,body); }
    @GetMapping("/staff/treatments") ResponseEntity<List<Map<String,Object>>> treatments(Principal actor) { return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(staff.treatments(actor.getName())); }
    @PostMapping("/staff/treatments") @ResponseStatus(HttpStatus.CREATED) Map<String,Object> addTreatment(Principal actor,@RequestBody Map<String,Object> body) { return staff.saveTreatment(actor.getName(),null,body); }
    @PutMapping("/staff/treatments/{id}") Map<String,Object> editTreatment(Principal actor,@PathVariable String id,@RequestBody Map<String,Object> body) { return staff.saveTreatment(actor.getName(),id,body); }
    @GetMapping("/staff/invoices") List<Map<String,Object>> invoices(Principal actor) { return staff.invoices(actor.getName()); }
    @PostMapping("/staff/invoices") @ResponseStatus(HttpStatus.CREATED) Map<String,Object> addInvoice(Principal actor,@RequestBody Map<String,Object> body) { return staff.createInvoice(actor.getName(),body); }
    @PostMapping("/staff/invoices/{id}/pay") Map<String,Object> pay(Principal actor,@PathVariable String id) { return staff.payInvoice(actor.getName(),id); }
    @GetMapping("/staff/stats") Map<String,Object> stats(Principal actor) { return staff.stats(actor.getName()); }
    @GetMapping("/staff/audit") List<Map<String,Object>> audit(Principal actor) { return staff.audit(actor.getName()); }
}
