package com.smartscheduler.controller;

import com.smartscheduler.dto.ApiResponse;
import com.smartscheduler.entity.CampusConfig;
import com.smartscheduler.repository.CampusConfigRepository;
import com.smartscheduler.service.AuditService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.*;

@RestController
@RequestMapping("/api/campus-config")
public class CampusConfigController {

    private static final List<String> DEFAULT_DEPARTMENTS = Arrays.asList(
            "Computer Science", "Artificial Intelligence", "Information Technology", "Data Science");
    private static final List<String> DEFAULT_GROUPS = Arrays.asList("Group A", "Group B", "Group C");

    @Autowired
    private CampusConfigRepository campusConfigRepository;

    @Autowired
    private AuditService auditService;

    private CampusConfig getOrInitConfig() {
        return campusConfigRepository.findById(1L).orElseGet(() -> campusConfigRepository.save(new CampusConfig()));
    }

    private List<String> parseCsv(String csv, List<String> fallback) {
        if (csv == null || csv.isBlank()) return fallback;
        List<String> list = Arrays.stream(csv.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .distinct()
                .toList();
        return list.isEmpty() ? fallback : list;
    }

    private Map<String, Object> toResponseMap(CampusConfig cfg) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("departments", parseCsv(cfg.getDepartmentsCsv(), DEFAULT_DEPARTMENTS));
        out.put("groups", parseCsv(cfg.getGroupsCsv(), DEFAULT_GROUPS));
        return out;
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> getCampusConfig() {
        return ResponseEntity.ok(toResponseMap(getOrInitConfig()));
    }

    private List<String> normalizeIncomingList(Object rawList) {
        if (!(rawList instanceof List<?> items)) return null;
        return items.stream()
                .map(v -> v != null ? v.toString().trim() : "")
                .filter(s -> !s.isEmpty())
                .distinct()
                .toList();
    }

    @PutMapping
    public ResponseEntity<ApiResponse> updateCampusConfig(@RequestBody Map<String, Object> body, Principal principal) {
        CampusConfig cfg = getOrInitConfig();
        List<String> depts = normalizeIncomingList(body.get("departments"));
        if (depts != null) {
            if (depts.isEmpty()) {
                return ResponseEntity.badRequest().body(new ApiResponse(false, "At least one department is required."));
            }
            cfg.setDepartmentsCsv(String.join(",", depts));
        }
        List<String> grps = normalizeIncomingList(body.get("groups"));
        if (grps != null) {
            if (grps.isEmpty()) {
                return ResponseEntity.badRequest().body(new ApiResponse(false, "At least one student group/section is required."));
            }
            cfg.setGroupsCsv(String.join(",", grps));
        }

        CampusConfig saved = campusConfigRepository.save(cfg);
        String actor = principal != null ? principal.getName() : "admin";
        auditService.logAction(actor, "UPDATE_CAMPUS_CONFIG", "CampusConfig", 1L,
                "Updated campus departments and groups");

        return ResponseEntity.ok(new ApiResponse(true, "Campus departments & student groups updated!", toResponseMap(saved)));
    }
}
