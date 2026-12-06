package com.smartscheduler.controller;

import com.smartscheduler.dto.ApiResponse;
import com.smartscheduler.entity.Room;
import com.smartscheduler.entity.Schedule;
import com.smartscheduler.exception.ResourceNotFoundException;
import com.smartscheduler.repository.RoomRepository;
import com.smartscheduler.repository.ScheduleRepository;
import com.smartscheduler.service.AuditService;
import com.smartscheduler.service.RealtimeEventService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api/rooms")
public class RoomController {

    @Autowired
    private RoomRepository roomRepository;

    @Autowired
    private ScheduleRepository scheduleRepository;

    @Autowired
    private AuditService auditService;

    @Autowired(required = false)
    private RealtimeEventService realtimeEventService;

    private void ensureSeedRooms() {
        if (roomRepository.count() == 0) {
            List<Room> seedRooms = Arrays.asList(
                    new Room("Room 101", "CS Building", 60, "LECTURE"),
                    new Room("Room 102", "CS Building", 60, "LECTURE"),
                    new Room("Room 201", "IT Building", 75, "LECTURE"),
                    new Room("Lab A", "CS Building", 35, "LAB"),
                    new Room("Lab B", "IT Building", 35, "LAB"),
                    new Room("Auditorium 1", "Main Block", 150, "SEMINAR")
            );
            roomRepository.saveAll(seedRooms);
        }
    }

    @Cacheable("rooms")
    @GetMapping
    public ResponseEntity<List<Room>> getAllRooms() {
        ensureSeedRooms();
        return ResponseEntity.ok(roomRepository.findAll());
    }

    @GetMapping("/utilization")
    public ResponseEntity<List<Map<String, Object>>> getRoomUtilization() {
        ensureSeedRooms();
        List<Room> rooms = roomRepository.findAll();
        List<Schedule> schedules = scheduleRepository.findAll();
        final int weeklySlotCapacity = 30; // 5 days * 6 prime slots

        List<Map<String, Object>> result = new ArrayList<>();
        for (Room room : rooms) {
            List<Schedule> roomSchedules = schedules.stream()
                    .filter(s -> room.getRoomNumber().equalsIgnoreCase(s.getRoomNumber())
                            && !"REJECTED".equalsIgnoreCase(s.getStatus()))
                    .toList();

            int bookedCount = roomSchedules.size();
            int utilPercent = Math.min(100, (int) Math.round((bookedCount * 100.0) / weeklySlotCapacity));

            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", room.getId());
            item.put("roomNumber", room.getRoomNumber());
            item.put("building", room.getBuilding());
            item.put("capacity", room.getCapacity());
            item.put("roomType", room.getRoomType());
            item.put("isAvailable", room.getIsAvailable());
            item.put("bookedSlots", bookedCount);
            item.put("weeklyCapacity", weeklySlotCapacity);
            item.put("utilizationPercent", utilPercent);
            item.put("schedules", roomSchedules);
            result.add(item);
        }
        return ResponseEntity.ok(result);
    }

    @Transactional
    @CacheEvict(value = {"rooms", "analytics"}, allEntries = true)
    @PostMapping
    public ResponseEntity<ApiResponse> createRoom(@RequestBody Room room) {
        if (room.getRoomNumber() == null || room.getRoomNumber().trim().isEmpty()) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "Room number is required!"));
        }
        if (roomRepository.findByRoomNumber(room.getRoomNumber().trim()).isPresent()) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "Room '" + room.getRoomNumber() + "' already exists!"));
        }
        room.setRoomNumber(room.getRoomNumber().trim());
        if (room.getIsAvailable() == null) room.setIsAvailable(true);
        Room saved = roomRepository.save(room);
        auditService.logAction("ADMIN", "CREATE_ROOM", "Room", saved.getId(), "Added room facility: " + saved.getRoomNumber());
        if (realtimeEventService != null) {
            realtimeEventService.broadcast("ROOM_UPDATED", Map.of("roomNumber", saved.getRoomNumber(), "action", "CREATED"));
        }
        return ResponseEntity.ok(new ApiResponse(true, "Room added successfully!", saved));
    }

    @Transactional
    @CacheEvict(value = {"rooms", "analytics"}, allEntries = true)
    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse> updateRoom(@PathVariable Long id, @RequestBody Room incoming) {
        Room existing = roomRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Room not found with id " + id));
        if (incoming.getRoomNumber() != null && !incoming.getRoomNumber().isBlank()) {
            existing.setRoomNumber(incoming.getRoomNumber().trim());
        }
        if (incoming.getBuilding() != null) existing.setBuilding(incoming.getBuilding());
        if (incoming.getCapacity() != null) existing.setCapacity(incoming.getCapacity());
        if (incoming.getRoomType() != null) existing.setRoomType(incoming.getRoomType());
        if (incoming.getIsAvailable() != null) existing.setIsAvailable(incoming.getIsAvailable());

        Room saved = roomRepository.save(existing);
        auditService.logAction("ADMIN", "UPDATE_ROOM", "Room", saved.getId(), "Updated facility: " + saved.getRoomNumber());
        if (realtimeEventService != null) {
            realtimeEventService.broadcast("ROOM_UPDATED", Map.of("roomNumber", saved.getRoomNumber(), "action", "UPDATED"));
        }
        return ResponseEntity.ok(new ApiResponse(true, "Room updated successfully!", saved));
    }

    @Transactional
    @CacheEvict(value = {"rooms", "analytics"}, allEntries = true)
    @PatchMapping("/{id}/availability")
    public ResponseEntity<ApiResponse> toggleAvailability(@PathVariable Long id) {
        Room room = roomRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Room not found with id " + id));
        boolean next = !Boolean.TRUE.equals(room.getIsAvailable());
        room.setIsAvailable(next);
        Room saved = roomRepository.save(room);
        auditService.logAction("ADMIN", "TOGGLE_ROOM_AVAILABILITY", "Room", saved.getId(),
                saved.getRoomNumber() + " availability changed to " + (next ? "AVAILABLE" : "MAINTENANCE"));
        if (realtimeEventService != null) {
            realtimeEventService.broadcast("ROOM_UPDATED", Map.of("roomNumber", saved.getRoomNumber(), "isAvailable", next));
        }
        return ResponseEntity.ok(new ApiResponse(true,
                saved.getRoomNumber() + " is now " + (next ? "Available" : "Under Maintenance"), saved));
    }

    @Transactional
    @CacheEvict(value = {"rooms", "analytics"}, allEntries = true)
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse> deleteRoom(@PathVariable Long id) {
        Room room = roomRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Room not found with id " + id));
        roomRepository.deleteById(id);
        auditService.logAction("ADMIN", "DELETE_ROOM", "Room", id, "Removed room facility: " + room.getRoomNumber());
        if (realtimeEventService != null) {
            realtimeEventService.broadcast("ROOM_UPDATED", Map.of("roomNumber", room.getRoomNumber(), "action", "DELETED"));
        }
        return ResponseEntity.ok(new ApiResponse(true, "Room deleted successfully!"));
    }
}
