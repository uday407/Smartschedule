package com.smartscheduler.service;

import com.smartscheduler.entity.Room;
import com.smartscheduler.entity.Schedule;
import com.smartscheduler.repository.RoomRepository;
import com.smartscheduler.repository.ScheduleRepository;
import com.smartscheduler.repository.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Caching;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

@Service
public class BackupService {

    @Autowired
    private RoomRepository roomRepository;

    @Autowired
    private ScheduleRepository scheduleRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private AuditService auditService;

    @Autowired(required = false)
    private RealtimeEventService realtimeEventService;

    public Map<String, Object> exportSnapshot(String actor) {
        List<Room> rooms = roomRepository.findAll();
        List<Schedule> schedules = scheduleRepository.findAll();

        Map<String, Object> snapshot = new LinkedHashMap<>();
        snapshot.put("version", "2.0");
        snapshot.put("application", "SmartScheduler-Plus");
        snapshot.put("exportedAt", Instant.now().toString());
        snapshot.put("exportedBy", actor);
        snapshot.put("counts", Map.of(
                "rooms", rooms.size(),
                "schedules", schedules.size(),
                "users", userRepository.count()
        ));
        snapshot.put("rooms", rooms);
        snapshot.put("schedules", schedules);

        auditService.logAction(actor, "BACKUP_EXPORT", "Database", null,
                "Exported full snapshot (" + rooms.size() + " rooms, " + schedules.size() + " schedules)");
        return snapshot;
    }

    @Transactional
    @Caching(evict = {
        @CacheEvict(value = "schedules", allEntries = true),
        @CacheEvict(value = "scheduleSearch", allEntries = true),
        @CacheEvict(value = "publishedSchedules", allEntries = true),
        @CacheEvict(value = "rooms", allEntries = true),
        @CacheEvict(value = "analytics", allEntries = true)
    })
    @SuppressWarnings("unchecked")
    public Map<String, Object> restoreSnapshot(Map<String, Object> payload, boolean replaceExisting, String actor) {
        if (payload == null || (!payload.containsKey("schedules") && !payload.containsKey("rooms"))) {
            throw new IllegalArgumentException("Invalid backup snapshot: missing 'schedules' or 'rooms' data.");
        }

        if (replaceExisting) {
            scheduleRepository.deleteAll();
        }

        int restoredRooms = 0;
        if (payload.get("rooms") instanceof List<?> roomList) {
            for (Object item : roomList) {
                if (!(item instanceof Map<?, ?> rm)) continue;
                String roomNumber = rm.get("roomNumber") != null ? rm.get("roomNumber").toString().trim() : null;
                if (roomNumber == null || roomNumber.isEmpty()) continue;

                Room room = roomRepository.findByRoomNumber(roomNumber).orElse(new Room());
                room.setRoomNumber(roomNumber);
                room.setBuilding(rm.get("building") != null ? rm.get("building").toString() : "Academic Block");
                room.setCapacity(rm.get("capacity") instanceof Number n ? n.intValue() : 60);
                room.setRoomType(rm.get("roomType") != null ? rm.get("roomType").toString() : "LECTURE");
                room.setIsAvailable(rm.get("isAvailable") instanceof Boolean b ? b : true);
                roomRepository.save(room);
                restoredRooms++;
            }
        }

        int restoredSchedules = 0;
        if (payload.get("schedules") instanceof List<?> schedList) {
            for (Object item : schedList) {
                if (!(item instanceof Map<?, ?> sm)) continue;
                String subject = sm.get("subject") != null ? sm.get("subject").toString() : null;
                String prof = sm.get("professorName") != null ? sm.get("professorName").toString() : null;
                String day = sm.get("day") != null ? sm.get("day").toString() : null;
                String time = sm.get("time") != null ? sm.get("time").toString() : null;
                if (subject == null || prof == null || day == null || time == null) continue;

                Schedule s = new Schedule();
                s.setSubject(subject);
                s.setProfessorName(prof);
                s.setProfessorEmail(sm.get("professorEmail") != null ? sm.get("professorEmail").toString() : null);
                s.setDay(day);
                s.setTime(time);
                s.setGroupName(sm.get("groupName") != null ? sm.get("groupName").toString() : "Group A");
                s.setRoomNumber(sm.get("roomNumber") != null ? sm.get("roomNumber").toString() : "Room 101");
                s.setCourseCode(sm.get("courseCode") != null ? sm.get("courseCode").toString() : null);
                s.setSessionType(sm.get("sessionType") != null ? sm.get("sessionType").toString() : "LECTURE");
                s.setDepartment(sm.get("department") != null ? sm.get("department").toString() : "Computer Science");
                s.setStatus(sm.get("status") != null ? sm.get("status").toString() : "PUBLISHED");
                s.setCreatedBy("RESTORE:" + actor);
                scheduleRepository.save(s);
                restoredSchedules++;
            }
        }

        auditService.logAction(actor, "BACKUP_RESTORE", "Database", null,
                "Restored " + restoredRooms + " room(s) and " + restoredSchedules + " schedule(s) (replaceExisting=" + replaceExisting + ")");

        if (realtimeEventService != null) {
            realtimeEventService.broadcast("SCHEDULE_UPDATED", Map.of("restoredSchedules", restoredSchedules));
        }

        return Map.of(
                "success", true,
                "restoredRooms", restoredRooms,
                "restoredSchedules", restoredSchedules,
                "replaceExisting", replaceExisting,
                "restoredAt", Instant.now().toString()
        );
    }
}
