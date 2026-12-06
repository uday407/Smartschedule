package com.smartscheduler.controller;

import com.smartscheduler.entity.Room;
import com.smartscheduler.entity.Schedule;
import com.smartscheduler.entity.User;
import com.smartscheduler.repository.RoomRepository;
import com.smartscheduler.repository.ScheduleRepository;
import com.smartscheduler.repository.UserRepository;
import com.smartscheduler.service.ConflictService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.*;

@RestController
public class AnalyticsController {

    @Autowired
    private ScheduleRepository scheduleRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private RoomRepository roomRepository;

    @Autowired
    private ConflictService conflictService;

    @Cacheable("analytics")
    @GetMapping("/api/analytics")
    public ResponseEntity<Map<String, Object>> getAnalytics() {
        List<Schedule> allSchedules = scheduleRepository.findAll();
        List<Room> rooms = roomRepository.findAll();

        Map<String, Long> dayStats = new LinkedHashMap<>();
        for (String d : Arrays.asList("Monday", "Tuesday", "Wednesday", "Thursday", "Friday")) {
            dayStats.put(d, 0L);
        }

        Map<String, Long> groupStats = new LinkedHashMap<>();
        Map<String, Long> subjectStats = new LinkedHashMap<>();
        Map<String, Long> timeSlotStats = new LinkedHashMap<>();
        for (String t : Arrays.asList("09:00 AM", "10:00 AM", "11:00 AM", "12:00 PM", "02:00 PM", "03:00 PM")) {
            timeSlotStats.put(t, 0L);
        }
        Map<String, Long> facultyWorkload = new LinkedHashMap<>();
        Map<String, Long> roomUsageStats = new LinkedHashMap<>();
        Map<String, Long> sessionTypeStats = new LinkedHashMap<>();
        Map<String, Map<String, Long>> dayTimeMatrix = new LinkedHashMap<>();
        for (String d : Arrays.asList("Monday", "Tuesday", "Wednesday", "Thursday", "Friday")) {
            Map<String, Long> row = new LinkedHashMap<>();
            for (String t : Arrays.asList("09:00 AM", "10:00 AM", "11:00 AM", "12:00 PM", "02:00 PM", "03:00 PM")) {
                row.put(t, 0L);
            }
            dayTimeMatrix.put(d, row);
        }

        long publishedCount = 0;
        long pendingCount = 0;
        long rejectedCount = 0;
        long conflictCount = 0;

        Set<String> activeSlotRoomKeys = new HashSet<>();

        for (Schedule s : allSchedules) {
            String status = s.getStatus() != null ? s.getStatus() : "PUBLISHED";
            if ("PUBLISHED".equalsIgnoreCase(status)) publishedCount++;
            else if ("PENDING_APPROVAL".equalsIgnoreCase(status)) pendingCount++;
            else if ("REJECTED".equalsIgnoreCase(status)) rejectedCount++;

            if (!"REJECTED".equalsIgnoreCase(status)) {
                String day = (s.getDay() != null) ? s.getDay().trim() : "Other";
                dayStats.put(day, dayStats.getOrDefault(day, 0L) + 1);

                String group = (s.getGroupName() != null) ? s.getGroupName() : "Unassigned";
                groupStats.put(group, groupStats.getOrDefault(group, 0L) + 1);

                String subject = (s.getSubject() != null) ? s.getSubject().trim() : "Other";
                subjectStats.put(subject, subjectStats.getOrDefault(subject, 0L) + 1);

                String time = (s.getTime() != null) ? s.getTime().trim() : "Other";
                timeSlotStats.put(time, timeSlotStats.getOrDefault(time, 0L) + 1);

                String prof = (s.getProfessorName() != null) ? s.getProfessorName().trim() : "Unassigned";
                facultyWorkload.put(prof, facultyWorkload.getOrDefault(prof, 0L) + 1);

                String room = (s.getRoomNumber() != null) ? s.getRoomNumber().trim() : "Unassigned";
                roomUsageStats.put(room, roomUsageStats.getOrDefault(room, 0L) + 1);

                String sType = (s.getSessionType() != null && !s.getSessionType().isBlank()) ? s.getSessionType() : "LECTURE";
                sessionTypeStats.put(sType, sessionTypeStats.getOrDefault(sType, 0L) + 1);

                activeSlotRoomKeys.add(day + "|" + time + "|" + room);
                if (dayTimeMatrix.containsKey(day)) {
                    Map<String, Long> row = dayTimeMatrix.get(day);
                    row.put(time, row.getOrDefault(time, 0L) + 1);
                }

                if (!conflictService.detectConflicts(s, s.getId()).isEmpty()) {
                    conflictCount++;
                }
            }
        }

        List<User> profs = userRepository.findByRole("PROFESSOR");
        List<User> students = userRepository.findByRole("STUDENT");

        long totalRooms = rooms.size();
        long availableRooms = rooms.stream().filter(r -> Boolean.TRUE.equals(r.getIsAvailable())).count();
        long effectiveRooms = Math.max(availableRooms, 1);
        // Total weekly prime slots = 5 days * 6 slots * available rooms
        double rawUtil = (activeSlotRoomKeys.size() * 100.0) / (30.0 * effectiveRooms);
        int roomUtilizationPercent = (int) Math.min(100, Math.round(rawUtil));

        long activeSchedules = publishedCount + pendingCount;
        int clashFreeScore = activeSchedules == 0 ? 100 : (int) Math.max(0, Math.round(((activeSchedules - conflictCount) * 100.0) / activeSchedules));

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("totalSchedules", (long) allSchedules.size());
        response.put("publishedCount", publishedCount);
        response.put("pendingCount", pendingCount);
        response.put("rejectedCount", rejectedCount);
        response.put("totalProfessors", (long) profs.size());
        response.put("totalStudents", (long) students.size());
        response.put("totalRooms", totalRooms);
        response.put("availableRooms", availableRooms);
        response.put("roomUtilizationPercent", roomUtilizationPercent);
        response.put("clashFreeScore", clashFreeScore);
        response.put("conflictCount", conflictCount);
        response.put("dayStats", dayStats);
        response.put("groupStats", groupStats);
        response.put("subjectStats", subjectStats);
        response.put("timeSlotStats", timeSlotStats);
        response.put("facultyWorkload", facultyWorkload);
        response.put("roomUsageStats", roomUsageStats);
        response.put("sessionTypeStats", sessionTypeStats);
        response.put("dayTimeMatrix", dayTimeMatrix);

        return ResponseEntity.ok(response);
    }
}
