package com.smartscheduler;

import com.smartscheduler.dto.AIGenerateRequest;
import com.smartscheduler.entity.Room;
import com.smartscheduler.entity.Schedule;
import com.smartscheduler.repository.RoomRepository;
import com.smartscheduler.repository.ScheduleRepository;
import com.smartscheduler.repository.UserRepository;
import com.smartscheduler.service.AIGeneratorService;
import com.smartscheduler.service.AuditService;
import com.smartscheduler.service.ConflictService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Collections;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class AIGeneratorServiceTest {

    @Mock
    private ScheduleRepository scheduleRepository;

    @Mock
    private ConflictService conflictService;

    @Mock
    private AuditService auditService;

    @Mock
    private RoomRepository roomRepository;

    @Mock
    private UserRepository userRepository;

    @InjectMocks
    private AIGeneratorService aiGeneratorService;

    @BeforeEach
    public void setUp() {
        when(roomRepository.findAll()).thenReturn(List.of(
                new Room("Room 101", "CS Building", 60, "LECTURE"),
                new Room("Lab A", "CS Building", 35, "LAB")
        ));
    }

    @Test
    public void testGenerateConflictFreeTimetableMatchesLabRooms() {
        AIGenerateRequest req = new AIGenerateRequest();
        req.setSubjects(List.of("Python Lab"));
        req.setProfessors(List.of("Dr. Uday Kumar"));
        req.setGroups(List.of("Group A"));
        req.setDays(List.of("Monday"));
        req.setTimeSlots(List.of("10:00 AM"));

        when(scheduleRepository.findAll()).thenReturn(Collections.emptyList());
        when(conflictService.detectConflicts(any(Schedule.class), isNull())).thenReturn(Collections.emptyList());
        when(scheduleRepository.save(any(Schedule.class))).thenAnswer(inv -> inv.getArgument(0));

        Map<String, Object> result = aiGeneratorService.generateConflictFreeTimetable(req, "admin");
        assertEquals(1, result.get("generatedCount"));
        assertEquals(100, result.get("placementRate"));

        @SuppressWarnings("unchecked")
        List<Schedule> schedules = (List<Schedule>) result.get("schedules");
        assertEquals("Lab A", schedules.get(0).getRoomNumber());
        assertEquals("LAB", schedules.get(0).getSessionType());
    }

    @Test
    public void testSuggestBestSlotsReturnsRankedRecommendations() {
        when(scheduleRepository.findAll()).thenReturn(Collections.emptyList());
        when(conflictService.detectConflicts(any(Schedule.class), isNull())).thenReturn(Collections.emptyList());

        Map<String, Object> res = aiGeneratorService.suggestBestSlots("AI Lab", "Dr. Uday Kumar", "Group A", "LAB", null);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> recs = (List<Map<String, Object>>) res.get("recommendations");
        assertFalse(recs.isEmpty());
        assertEquals("Lab A", recs.get(0).get("roomNumber"));
        assertTrue((Integer) recs.get(0).get("score") >= 80);
    }

    @Test
    public void testAskAcademicAssistantAnswersFreeRooms() {
        Schedule busy = new Schedule();
        busy.setDay("Monday");
        busy.setTime("10:00 AM");
        busy.setRoomNumber("Room 101");
        busy.setStatus("PUBLISHED");
        busy.setProfessorName("Dr. Uday Kumar");
        busy.setSubject("Algorithms");
        busy.setGroupName("Group A");

        when(scheduleRepository.findAll()).thenReturn(List.of(busy));
        when(userRepository.findByRole("PROFESSOR")).thenReturn(Collections.emptyList());

        Map<String, Object> answer = aiGeneratorService.askAcademicAssistant("Which rooms are free on Monday at 10:00 AM?", "admin", "HOD");
        assertTrue(answer.get("reply").toString().contains("1 available facility"));
        @SuppressWarnings("unchecked")
        List<String> highlights = (List<String>) answer.get("highlights");
        assertTrue(highlights.get(0).contains("Lab A"));
    }
}
