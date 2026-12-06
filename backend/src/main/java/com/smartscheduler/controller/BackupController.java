package com.smartscheduler.controller;

import com.smartscheduler.service.BackupService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.Map;

@RestController
@RequestMapping("/api/backup")
public class BackupController {

    @Autowired
    private BackupService backupService;

    @GetMapping("/export")
    public ResponseEntity<Map<String, Object>> exportBackup(Principal principal) {
        String actor = principal != null ? principal.getName() : "admin";
        return ResponseEntity.ok(backupService.exportSnapshot(actor));
    }

    @PostMapping("/restore")
    public ResponseEntity<Map<String, Object>> restoreBackup(
            @RequestBody Map<String, Object> payload,
            @RequestParam(defaultValue = "false") boolean replaceExisting,
            Principal principal) {
        String actor = principal != null ? principal.getName() : "admin";
        return ResponseEntity.ok(backupService.restoreSnapshot(payload, replaceExisting, actor));
    }
}
