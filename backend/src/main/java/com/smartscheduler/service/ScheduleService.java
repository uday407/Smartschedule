package com.smartscheduler.service;

import com.smartscheduler.entity.Schedule;
import com.smartscheduler.exception.ConflictException;
import com.smartscheduler.exception.ResourceNotFoundException;
import com.smartscheduler.repository.ScheduleRepository;
import com.smartscheduler.repository.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.cache.annotation.Caching;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;

@Service
public class ScheduleService {

    @Autowired
    private ScheduleRepository scheduleRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ConflictService conflictService;

    @Autowired
    private AuditService auditService;

    @Autowired
    private NotificationService notificationService;

    @Autowired
    private EmailService emailService;

    @Autowired(required = false)
    private RealtimeEventService realtimeEventService;

    private void emitEvent(String type, Long id, String subject, String status) {
        if (realtimeEventService != null) {
            realtimeEventService.broadcast(type, java.util.Map.of(
                    "scheduleId", id != null ? id : 0L,
                    "subject", subject != null ? subject : "",
                    "status", status != null ? status : ""
            ));
        }
    }

    @org.springframework.beans.factory.annotation.Value("${spring.mail.username:n.udaykumar2005@gmail.com}")
    private String targetMailUsername = "n.udaykumar2005@gmail.com";

    private String resolveRecipientEmail(Schedule s) {
        if (s.getProfessorEmail() != null && s.getProfessorEmail().contains("@")) {
            return s.getProfessorEmail().trim();
        }
        if (s.getCreatedBy() != null && s.getCreatedBy().contains("@")) {
            return s.getCreatedBy().trim();
        }
        if (userRepository != null) {
            if (s.getCreatedBy() != null) {
                Optional<com.smartscheduler.entity.User> uOpt = userRepository.findByUsername(s.getCreatedBy());
                if (uOpt.isPresent() && uOpt.get().getUsername().contains("@")) {
                    return uOpt.get().getUsername();
                }
            }
            if (s.getProfessorName() != null) {
                Optional<com.smartscheduler.entity.User> uOpt = userRepository.findByUsername(s.getProfessorName());
                if (uOpt.isPresent() && uOpt.get().getUsername().contains("@")) {
                    return uOpt.get().getUsername();
                }
            }
        }
        return targetMailUsername;
    }

    @Cacheable("schedules")
    public List<Schedule> getAllSchedules() {
        return scheduleRepository.findAll();
    }

    @Cacheable(value = "scheduleSearch", key = "{#page, #size, #professor, #day, #status, #subject}")
    public Page<Schedule> getSchedulesPaged(int page, int size, String professor, String day, String status, String subject) {
        Pageable pageable = PageRequest.of(page, size, Sort.by("id").descending());
        return scheduleRepository.searchSchedulesPaged(professor, day, status, subject, pageable);
    }

    @Cacheable("publishedSchedules")
    public List<Schedule> getPublishedSchedules() {
        return scheduleRepository.findByStatus("PUBLISHED");
    }

    public List<Schedule> getPendingApprovalSchedules() {
        return scheduleRepository.findByStatus("PENDING_APPROVAL");
    }

    @Transactional
    @Caching(evict = {
        @CacheEvict(value = "schedules", allEntries = true),
        @CacheEvict(value = "scheduleSearch", allEntries = true),
        @CacheEvict(value = "publishedSchedules", allEntries = true),
        @CacheEvict(value = "analytics", allEntries = true)
    })
    public Schedule createSchedule(Schedule s, String actorUsername, String userRole) {
        List<String> conflicts = conflictService.detectConflicts(s, null);
        if (!conflicts.isEmpty()) {
            throw new ConflictException(String.join(" | ", conflicts));
        }

        s.setCreatedBy(actorUsername);
        if ("HOD".equalsIgnoreCase(userRole) || "ADMIN".equalsIgnoreCase(userRole)) {
            s.setStatus("PUBLISHED");
        } else {
            s.setStatus("PENDING_APPROVAL");
        }

        Schedule saved = scheduleRepository.save(s);

        auditService.logAction(actorUsername, "CREATE_SCHEDULE", "Schedule", saved.getId(),
                "Created class '" + s.getSubject() + "' for " + s.getProfessorName() + " (" + s.getGroupName() + ") - Status: " + s.getStatus());

        if ("PENDING_APPROVAL".equals(s.getStatus())) {
            notificationService.sendNotification("admin", "New Schedule Pending Approval",
                    "Prof. " + s.getProfessorName() + " requested class '" + s.getSubject() + "' on " + s.getDay() + " @ " + s.getTime(), "APPROVAL");
        } else {
            notificationService.sendNotification("ALL", "New Class Scheduled",
                    "Class '" + s.getSubject() + "' assigned to " + s.getProfessorName() + " in " + s.getRoomNumber(), "TIMETABLE_CHANGE");
        }

        String recipientEmail = resolveRecipientEmail(s);

        // Email Notification Dispatch
        emailService.sendScheduleNotification(
                recipientEmail,
                "📅 SmartScheduler Alert: New Class Assigned - " + s.getSubject(),
                "Dear " + s.getProfessorName() + ",\n\nA new class session for '" + s.getSubject() +
                "' has been assigned to you on " + s.getDay() + " at " + s.getTime() + " in " + s.getRoomNumber() + ".\nStatus: " + s.getStatus()
        );

        emitEvent("SCHEDULE_CREATED", saved.getId(), saved.getSubject(), saved.getStatus());

        return saved;
    }

    @Transactional
    @Caching(evict = {
        @CacheEvict(value = "schedules", allEntries = true),
        @CacheEvict(value = "scheduleSearch", allEntries = true),
        @CacheEvict(value = "publishedSchedules", allEntries = true),
        @CacheEvict(value = "analytics", allEntries = true)
    })
    public Schedule updateSchedule(Long id, Schedule incoming, String actorUsername) {
        Schedule existing = scheduleRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Schedule not found with id " + id));

        List<String> conflicts = conflictService.detectConflicts(incoming, id);
        if (!conflicts.isEmpty()) {
            throw new ConflictException(String.join(" | ", conflicts));
        }

        existing.setSubject(incoming.getSubject());
        existing.setProfessorName(incoming.getProfessorName());
        existing.setProfessorEmail(incoming.getProfessorEmail());
        existing.setDay(incoming.getDay());
        existing.setTime(incoming.getTime());
        existing.setGroupName(incoming.getGroupName());
        existing.setRoomNumber(incoming.getRoomNumber());
        if (incoming.getCourseCode() != null) existing.setCourseCode(incoming.getCourseCode());
        if (incoming.getSessionType() != null) existing.setSessionType(incoming.getSessionType());
        if (incoming.getDepartment() != null) existing.setDepartment(incoming.getDepartment());

        Schedule saved = scheduleRepository.save(existing);

        auditService.logAction(actorUsername, "UPDATE_SCHEDULE", "Schedule", saved.getId(),
                "Rescheduled '" + saved.getSubject() + "' to " + saved.getDay() + " @ " + saved.getTime() + " in " + saved.getRoomNumber());

        notificationService.sendNotification("ALL", "Timetable Updated",
                "Class '" + saved.getSubject() + "' (" + saved.getGroupName() + ") moved to " + saved.getDay() + " @ " + saved.getTime() + " in " + saved.getRoomNumber(),
                "TIMETABLE_CHANGE");

        emitEvent("SCHEDULE_UPDATED", saved.getId(), saved.getSubject(), saved.getStatus());
        return saved;
    }

    @Transactional
    @Caching(evict = {
        @CacheEvict(value = "schedules", allEntries = true),
        @CacheEvict(value = "scheduleSearch", allEntries = true),
        @CacheEvict(value = "publishedSchedules", allEntries = true),
        @CacheEvict(value = "analytics", allEntries = true)
    })
    public Schedule updateScheduleStatus(Long id, String status, String reason, String actorUsername) {
        Schedule s = scheduleRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Schedule not found with id " + id));

        s.setStatus(status);
        if (reason != null) {
            s.setRejectionReason(reason);
        }

        Schedule updated = scheduleRepository.save(s);

        auditService.logAction(actorUsername, status + "_SCHEDULE", "Schedule", id,
                "Schedule ID " + id + " (" + s.getSubject() + ") updated status to " + status + (reason != null ? ". Reason: " + reason : ""));

        notificationService.sendNotification(s.getProfessorName(), "Schedule Status Update",
                "Your proposed class '" + s.getSubject() + "' status is now: " + status, "APPROVAL");

        String recipientEmail = resolveRecipientEmail(s);

        // Email Status Update Alert
        emailService.sendScheduleNotification(
                recipientEmail,
                "🔔 SmartScheduler Alert: Schedule Approval Status Updated - " + status,
                "Dear " + s.getProfessorName() + ",\n\nYour proposed class '" + s.getSubject() +
                "' for " + s.getDay() + " @ " + s.getTime() + " has been updated to: " + status +
                (reason != null ? "\nReason: " + reason : "")
        );

        emitEvent("SCHEDULE_STATUS_CHANGED", updated.getId(), updated.getSubject(), updated.getStatus());

        return updated;
    }

    @Transactional
    @Caching(evict = {
        @CacheEvict(value = "schedules", allEntries = true),
        @CacheEvict(value = "scheduleSearch", allEntries = true),
        @CacheEvict(value = "publishedSchedules", allEntries = true),
        @CacheEvict(value = "analytics", allEntries = true)
    })
    public void deleteSchedule(Long id, String actorUsername) {
        Schedule s = scheduleRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Schedule not found with id " + id));

        scheduleRepository.deleteById(id);

        auditService.logAction(actorUsername, "DELETE_SCHEDULE", "Schedule", id,
                "Deleted class '" + s.getSubject() + "' assigned to " + s.getProfessorName());

        emitEvent("SCHEDULE_DELETED", id, s.getSubject(), "DELETED");
    }
}
