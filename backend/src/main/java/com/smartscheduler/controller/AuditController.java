package com.smartscheduler.controller;

import com.smartscheduler.dto.AIGenerateRequest;
import com.smartscheduler.dto.ApiResponse;
import com.smartscheduler.entity.AuditLog;
import com.smartscheduler.entity.Notification;
import com.smartscheduler.service.AIGeneratorService;
import com.smartscheduler.service.AuditService;
import com.smartscheduler.service.NotificationService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.List;
import java.util.Map;

@RestController
public class AuditController {

    @Autowired
    private AuditService auditService;

    @Autowired
    private NotificationService notificationService;

    @Autowired
    private AIGeneratorService aiGeneratorService;

    @GetMapping("/api/audit-logs")
    public ResponseEntity<List<AuditLog>> getAuditLogs() {
        return ResponseEntity.ok(auditService.getRecentLogs());
    }

    @GetMapping("/api/notifications")
    public ResponseEntity<List<Notification>> getNotifications(@RequestParam(defaultValue = "admin") String username) {
        return ResponseEntity.ok(notificationService.getNotificationsForUser(username));
    }

    @PutMapping("/api/notifications/{id}/read")
    public ResponseEntity<ApiResponse> markNotificationRead(@PathVariable Long id) {
        notificationService.markAsRead(id);
        return ResponseEntity.ok(new ApiResponse(true, "Notification marked as read"));
    }

    @PutMapping("/api/notifications/read-all")
    public ResponseEntity<ApiResponse> markAllNotificationsRead(@RequestParam(defaultValue = "admin") String username) {
        int count = notificationService.markAllAsRead(username);
        return ResponseEntity.ok(new ApiResponse(true, "Marked " + count + " notifications as read"));
    }

    @PostMapping("/api/ai/generate-timetable")
    public ResponseEntity<Map<String, Object>> generateAITimetable(@RequestBody(required = false) AIGenerateRequest req,
                                                                   Principal principal) {
        if (req == null) {
            req = new AIGenerateRequest();
        }
        String actor = principal != null ? principal.getName() : "admin";
        Map<String, Object> result = aiGeneratorService.generateConflictFreeTimetable(req, actor);
        return ResponseEntity.ok(result);
    }

    @PostMapping("/api/ai/suggest-slots")
    public ResponseEntity<Map<String, Object>> suggestBestSlots(@RequestBody(required = false) Map<String, Object> body) {
        Map<String, Object> req = body != null ? body : Map.of();
        String subject = req.get("subject") != null ? req.get("subject").toString() : "";
        String professorName = req.get("professorName") != null ? req.get("professorName").toString() : "";
        String groupName = req.get("groupName") != null ? req.get("groupName").toString() : "";
        String sessionType = req.get("sessionType") != null ? req.get("sessionType").toString() : "";
        Long excludeId = null;
        if (req.get("excludeId") != null && !req.get("excludeId").toString().isBlank()) {
            try { excludeId = Long.parseLong(req.get("excludeId").toString()); } catch (NumberFormatException ignored) {}
        }
        return ResponseEntity.ok(aiGeneratorService.suggestBestSlots(subject, professorName, groupName, sessionType, excludeId));
    }

    @GetMapping("/api/ai/health-insights")
    public ResponseEntity<Map<String, Object>> getHealthInsights() {
        return ResponseEntity.ok(aiGeneratorService.getHealthInsights());
    }

    @GetMapping("/api/ai/suggest-substitute")
    public ResponseEntity<Map<String, Object>> suggestSubstitute(
            @RequestParam String day,
            @RequestParam String time,
            @RequestParam(required = false, defaultValue = "") String absentProfessor) {
        return ResponseEntity.ok(aiGeneratorService.suggestSubstituteFaculty(day, time, absentProfessor));
    }

    @PostMapping("/api/ai/assistant")
    public ResponseEntity<Map<String, Object>> askAssistant(@RequestBody Map<String, String> body, Principal principal) {
        String query = body != null ? body.getOrDefault("query", "") : "";
        String username = body != null && body.containsKey("username") ? body.get("username")
                : (principal != null ? principal.getName() : "admin");
        String role = body != null ? body.getOrDefault("role", "HOD") : "HOD";
        return ResponseEntity.ok(aiGeneratorService.askAcademicAssistant(query, username, role));
    }
}
