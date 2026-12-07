package com.smartscheduler.controller;

import com.smartscheduler.dto.ApiResponse;
import com.smartscheduler.entity.Schedule;
import com.smartscheduler.entity.User;
import com.smartscheduler.repository.RefreshTokenRepository;
import com.smartscheduler.repository.ScheduleRepository;
import com.smartscheduler.repository.UserRepository;
import com.smartscheduler.service.AuditService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.*;

@RestController
@RequestMapping("/api/admin/users")
public class AdminUserController {

    private static final String PRIMARY_ADMIN_USERNAME = "admin";

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private RefreshTokenRepository refreshTokenRepository;

    @Autowired
    private ScheduleRepository scheduleRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private AuditService auditService;

    private boolean isPrimaryActor(Principal principal) {
        return principal != null && PRIMARY_ADMIN_USERNAME.equalsIgnoreCase(principal.getName());
    }

    private Map<String, Object> toUserSummary(User u) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", u.getId());
        item.put("username", u.getUsername());
        item.put("fullName", u.getFullName());
        item.put("role", u.getRole());
        item.put("department", u.getDepartment() != null ? u.getDepartment() : "Computer Science");
        item.put("mobile", u.getMobile() != null ? u.getMobile() : "");
        item.put("email", u.resolveContactEmail());
        item.put("section", User.sanitizeSectionForRole(u.getRole(), u.getSection()));
        item.put("emailVerified", u.isEmailVerified());
        item.put("isPrimaryAdmin", PRIMARY_ADMIN_USERNAME.equalsIgnoreCase(u.getUsername()));
        return item;
    }

    @GetMapping
    public ResponseEntity<List<Map<String, Object>>> listAllUsers() {
        List<User> users = userRepository.findAll();
        users.sort(Comparator
                .comparing((User u) -> !PRIMARY_ADMIN_USERNAME.equalsIgnoreCase(u.getUsername()))
                .thenComparing(User::getRole, Comparator.nullsLast(String::compareTo))
                .thenComparing(User::getUsername, Comparator.nullsLast(String::compareToIgnoreCase)));
        return ResponseEntity.ok(users.stream().map(this::toUserSummary).toList());
    }

    @PostMapping
    public ResponseEntity<ApiResponse> createUserByAdmin(@RequestBody Map<String, Object> body, Principal principal) {
        String cleanUsername = body.get("username") != null ? body.get("username").toString().trim() : "";
        String password = body.get("password") != null ? body.get("password").toString().trim() : "";
        String fullName = body.get("fullName") != null ? body.get("fullName").toString().trim() : "";
        String role = User.normalizeRole(body.get("role") != null ? body.get("role").toString() : "PROFESSOR");
        String department = body.get("department") != null ? body.get("department").toString().trim() : "Computer Science";
        String mobile = body.get("mobile") != null ? body.get("mobile").toString().trim() : "";
        String email = body.get("email") != null ? body.get("email").toString().trim() : "";
        String section = body.get("section") != null ? body.get("section").toString() : "";

        if (cleanUsername.isEmpty() || password.isEmpty() || fullName.isEmpty()) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "Username, full name, and password are required!"));
        }
        if (userRepository.findByUsernameIgnoreCase(cleanUsername).isPresent()
                || userRepository.findFirstByEmailIgnoreCase(cleanUsername).isPresent()) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "An account with that username/ID already exists!"));
        }
        if (email.isEmpty() && cleanUsername.contains("@")) {
            email = cleanUsername;
        }
        if (!email.isEmpty() && (userRepository.findByUsernameIgnoreCase(email).isPresent()
                || userRepository.findFirstByEmailIgnoreCase(email).isPresent())) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "That email address is already linked to another account!"));
        }

        User newUser = new User();
        newUser.setUsername(cleanUsername);
        newUser.setPassword(passwordEncoder.encode(password));
        newUser.setFullName(fullName);
        newUser.setRole(role);
        newUser.setDepartment(department.isEmpty() ? "Computer Science" : department);
        newUser.setMobile(mobile);
        newUser.setEmail(email);
        newUser.setSection(User.sanitizeSectionForRole(role, section));
        newUser.setEmailVerified(true);
        newUser.setImageUrl("https://ui-avatars.com/api/?name=" + fullName);

        User saved = userRepository.save(newUser);
        String actor = principal != null ? principal.getName() : PRIMARY_ADMIN_USERNAME;
        auditService.logAction(actor, "ADMIN_CREATE_USER", "User", saved.getId(),
                "Admin created " + saved.getRole() + " account: " + saved.getUsername());

        return ResponseEntity.ok(new ApiResponse(true,
                "Created " + saved.getRole() + " account for " + saved.getFullName() + "!",
                toUserSummary(saved)));
    }

    @PutMapping("/{id}/role")
    public ResponseEntity<ApiResponse> updateUserByAdmin(@PathVariable Long id,
                                                         @RequestBody Map<String, Object> body,
                                                         Principal principal) {
        User target = userRepository.findById(id).orElse(null);
        if (target == null) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "User not found!"));
        }

        boolean actorIsPrimary = isPrimaryActor(principal);
        boolean targetIsPrimary = PRIMARY_ADMIN_USERNAME.equalsIgnoreCase(target.getUsername());
        boolean targetIsHod = "HOD".equalsIgnoreCase(target.getRole());

        if (targetIsPrimary && body.containsKey("role") && !"HOD".equals(User.normalizeRole(String.valueOf(body.get("role"))))) {
            return ResponseEntity.status(403).body(new ApiResponse(false, "Primary Admin ('admin') cannot be demoted."));
        }
        if (targetIsHod && !actorIsPrimary && !target.getUsername().equalsIgnoreCase(principal != null ? principal.getName() : "")) {
            return ResponseEntity.status(403).body(new ApiResponse(false, "Only Primary Admin ('admin') can modify other HOD/Admin accounts."));
        }

        if (body.get("role") != null) {
            target.setRole(User.normalizeRole(body.get("role").toString()));
        }
        if (body.get("department") != null && !body.get("department").toString().trim().isEmpty()) {
            target.setDepartment(body.get("department").toString().trim());
        }
        if (body.containsKey("mobile") && body.get("mobile") != null) {
            target.setMobile(body.get("mobile").toString().trim());
        }
        if (body.containsKey("emailVerified") && body.get("emailVerified") != null) {
            target.setEmailVerified(Boolean.parseBoolean(body.get("emailVerified").toString()));
        }
        target.setSection(User.sanitizeSectionForRole(target.getRole(),
                body.containsKey("section") && body.get("section") != null ? body.get("section").toString() : target.getSection()));

        User saved = userRepository.save(target);
        String actor = principal != null ? principal.getName() : PRIMARY_ADMIN_USERNAME;
        auditService.logAction(actor, "ADMIN_UPDATE_USER", "User", saved.getId(),
                "Updated user " + saved.getUsername() + " -> role=" + saved.getRole());

        return ResponseEntity.ok(new ApiResponse(true, "Updated account for " + saved.getUsername() + "!", toUserSummary(saved)));
    }

    @Transactional
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse> deleteUserByAdmin(@PathVariable Long id, Principal principal) {
        User target = userRepository.findById(id).orElse(null);
        if (target == null) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "User not found!"));
        }
        if (PRIMARY_ADMIN_USERNAME.equalsIgnoreCase(target.getUsername())) {
            return ResponseEntity.status(403).body(new ApiResponse(false, "Primary Admin ('admin') cannot be deleted."));
        }
        if (principal != null && principal.getName().equalsIgnoreCase(target.getUsername())) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "You cannot delete your own active admin session."));
        }
        if ("HOD".equalsIgnoreCase(target.getRole()) && !isPrimaryActor(principal)) {
            return ResponseEntity.status(403).body(new ApiResponse(false, "Only Primary Admin ('admin') can delete another HOD/Admin."));
        }

        refreshTokenRepository.deleteByUser(target);
        userRepository.delete(target);

        String actor = principal != null ? principal.getName() : PRIMARY_ADMIN_USERNAME;
        auditService.logAction(actor, "ADMIN_DELETE_USER", "User", id,
                "Deleted user account: " + target.getUsername());

        return ResponseEntity.ok(new ApiResponse(true, "Deleted account '" + target.getUsername() + "'."));
    }

    @Transactional
    @CacheEvict(value = {"schedules", "rooms", "analytics"}, allEntries = true)
    @DeleteMapping("/demo-data")
    public ResponseEntity<ApiResponse> purgeDemoData(Principal principal) {
        if (!isPrimaryActor(principal)) {
            return ResponseEntity.status(403).body(new ApiResponse(false, "Only Primary Admin ('admin') can purge seeded demo data."));
        }
        List<String> demoUsernames = List.of(
                "uday",
                "student",
                "n.udaykumar2005@gmail.com",
                "srikanth.prof@university.edu",
                "anitha.sharma@university.edu",
                "rajesh.verma@university.edu"
        );
        int removedUsers = 0;
        for (String uname : demoUsernames) {
            Optional<User> found = userRepository.findByUsernameIgnoreCase(uname);
            if (found.isPresent()) {
                refreshTokenRepository.deleteByUser(found.get());
                userRepository.delete(found.get());
                removedUsers++;
            }
        }
        List<Schedule> seededSchedules = scheduleRepository.findAll().stream()
                .filter(s -> "System Seeder".equalsIgnoreCase(s.getCreatedBy()))
                .toList();
        scheduleRepository.deleteAll(seededSchedules);

        auditService.logAction(PRIMARY_ADMIN_USERNAME, "PURGE_DEMO_DATA", "System", null,
                "Purged " + removedUsers + " demo users and " + seededSchedules.size() + " seeded schedules");

        return ResponseEntity.ok(new ApiResponse(true,
                "Removed " + removedUsers + " demo account(s) and " + seededSchedules.size() + " sample schedule(s)!",
                Map.of("removedUsers", removedUsers, "removedSchedules", seededSchedules.size())));
    }
}
