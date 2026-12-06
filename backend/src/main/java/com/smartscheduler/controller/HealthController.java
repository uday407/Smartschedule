package com.smartscheduler.controller;

import com.smartscheduler.service.EmailService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.Map;

@RestController
public class HealthController {

    @Autowired
    private EmailService emailService;

    @GetMapping("/")
    public ResponseEntity<Map<String, Object>> rootHealth() {
        Map<String, Object> response = new HashMap<>();
        response.put("status", "UP");
        response.put("service", "SmartScheduler-Plus Enterprise Backend");
        response.put("swaggerUi", "/swagger-ui/index.html");
        response.put("apiDocs", "/v3/api-docs");
        return ResponseEntity.ok(response);
    }

    @GetMapping("/api/health")
    public ResponseEntity<Map<String, Object>> apiHealth() {
        Map<String, Object> response = new HashMap<>();
        response.put("status", "UP");
        response.put("timestamp", System.currentTimeMillis());
        return ResponseEntity.ok(response);
    }

    @GetMapping("/api/email/status")
    public ResponseEntity<Map<String, Object>> emailStatus() {
        return ResponseEntity.ok(emailService.getEmailStatus());
    }

    @PostMapping("/api/email/test")
    public ResponseEntity<Map<String, Object>> sendTestEmail(@RequestBody(required = false) Map<String, String> body) {
        String target = body != null ? body.get("toEmail") : null;
        return ResponseEntity.ok(emailService.sendTestEmailSync(target));
    }

    @GetMapping("/api/test-email")
    public ResponseEntity<Map<String, Object>> testEmail() {
        return ResponseEntity.ok(emailService.sendTestEmailSync(null));
    }
}
