package com.smartscheduler.service;

import com.smartscheduler.dto.AIGenerateRequest;
import com.smartscheduler.entity.Room;
import com.smartscheduler.entity.Schedule;
import com.smartscheduler.entity.User;
import com.smartscheduler.repository.RoomRepository;
import com.smartscheduler.repository.ScheduleRepository;
import com.smartscheduler.repository.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Caching;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
public class AIGeneratorService {

    private static final List<String> DEFAULT_DAYS = Arrays.asList("Monday", "Tuesday", "Wednesday", "Thursday", "Friday");
    private static final List<String> DEFAULT_SLOTS = Arrays.asList("09:00 AM", "10:00 AM", "11:00 AM", "12:00 PM", "02:00 PM", "03:00 PM");

    @Autowired
    private ScheduleRepository scheduleRepository;

    @Autowired
    private ConflictService conflictService;

    @Autowired
    private AuditService auditService;

    @Autowired(required = false)
    private RoomRepository roomRepository;

    @Autowired(required = false)
    private UserRepository userRepository;

    @Autowired(required = false)
    private NotificationService notificationService;

    @Autowired(required = false)
    private RealtimeEventService realtimeEventService;

    private List<Room> resolveAvailableRooms(List<String> requestedRooms) {
        List<Room> dbRooms = roomRepository != null ? roomRepository.findAll() : Collections.emptyList();
        if (requestedRooms != null && !requestedRooms.isEmpty()) {
            List<Room> custom = new ArrayList<>();
            for (String rn : requestedRooms) {
                Optional<Room> found = dbRooms.stream().filter(r -> r.getRoomNumber().equalsIgnoreCase(rn.trim())).findFirst();
                if (found.isPresent()) {
                    if (Boolean.TRUE.equals(found.get().getIsAvailable())) {
                        custom.add(found.get());
                    }
                } else {
                    String type = rn.toLowerCase().contains("lab") ? "LAB" : rn.toLowerCase().contains("aud") ? "SEMINAR" : "LECTURE";
                    custom.add(new Room(rn.trim(), "Academic Block", type.equals("LAB") ? 35 : 60, type));
                }
            }
            return custom;
        }
        if (!dbRooms.isEmpty()) {
            List<Room> avail = dbRooms.stream().filter(r -> Boolean.TRUE.equals(r.getIsAvailable())).toList();
            if (!avail.isEmpty()) return avail;
        }
        return Arrays.asList(
                new Room("Room 101", "CS Building", 60, "LECTURE"),
                new Room("Room 102", "CS Building", 60, "LECTURE"),
                new Room("Room 201", "IT Building", 75, "LECTURE"),
                new Room("Lab A", "CS Building", 35, "LAB"),
                new Room("Lab B", "IT Building", 35, "LAB")
        );
    }

    private String inferSessionType(String subject) {
        if (subject == null) return "LECTURE";
        String lower = subject.toLowerCase();
        if (lower.contains("lab") || lower.contains("practical") || lower.contains("workshop")) return "LAB";
        if (lower.contains("seminar") || lower.contains("capstone") || lower.contains("colloquium")) return "SEMINAR";
        return "LECTURE";
    }

    private String inferCourseCode(String subject, int index) {
        if (subject == null || subject.isBlank()) return "CS" + (301 + index);
        String lower = subject.toLowerCase();
        String prefix = lower.contains("ai") || lower.contains("machine") || lower.contains("neural") || lower.contains("python") ? "AI"
                : lower.contains("web") || lower.contains("cloud") || lower.contains("network") ? "IT" : "CS";
        return prefix + (301 + (Math.abs(subject.hashCode()) % 180));
    }

    @Transactional
    @Caching(evict = {
        @CacheEvict(value = "schedules", allEntries = true),
        @CacheEvict(value = "scheduleSearch", allEntries = true),
        @CacheEvict(value = "publishedSchedules", allEntries = true),
        @CacheEvict(value = "analytics", allEntries = true)
    })
    public Map<String, Object> generateConflictFreeTimetable(AIGenerateRequest req, String actorUsername) {
        List<String> days = (req.getDays() != null && !req.getDays().isEmpty()) ? req.getDays() : DEFAULT_DAYS;
        List<String> timeSlots = (req.getTimeSlots() != null && !req.getTimeSlots().isEmpty()) ? req.getTimeSlots() : DEFAULT_SLOTS;
        List<Room> rooms = resolveAvailableRooms(req.getRooms());

        List<String> profs = (req.getProfessors() != null && !req.getProfessors().isEmpty()) ? req.getProfessors() :
                Arrays.asList("Dr. Uday Kumar", "Prof. Srikanth", "Dr. Anitha Sharma", "Dr. Rajesh Verma");

        List<String> subjects = (req.getSubjects() != null && !req.getSubjects().isEmpty()) ? req.getSubjects() :
                Arrays.asList("Java Programming", "Operating Systems", "Python for ML Lab", "Database Systems", "Data Structures");

        List<String> groups = (req.getGroups() != null && !req.getGroups().isEmpty()) ? req.getGroups() :
                Arrays.asList("Group A", "Group B", "Group C");

        boolean respectRoomTypes = req.getRespectRoomTypes() == null || req.getRespectRoomTypes();
        boolean balanceDailyLoad = req.getBalanceDailyLoad() == null || req.getBalanceDailyLoad();
        boolean avoidSameSubject = req.getAvoidSameSubjectSameDay() == null || req.getAvoidSameSubjectSameDay();

        List<Schedule> existingAll = scheduleRepository.findAll();
        Map<String, Integer> groupDayCount = new HashMap<>();
        Map<String, Integer> profDayCount = new HashMap<>();
        Set<String> groupDaySubject = new HashSet<>();

        for (Schedule ex : existingAll) {
            if ("REJECTED".equalsIgnoreCase(ex.getStatus())) continue;
            groupDayCount.merge(ex.getGroupName() + "|" + ex.getDay(), 1, Integer::sum);
            profDayCount.merge(ex.getProfessorName() + "|" + ex.getDay(), 1, Integer::sum);
            groupDaySubject.add(ex.getGroupName() + "|" + ex.getDay() + "|" + ex.getSubject());
        }

        List<Schedule> generatedSchedules = new ArrayList<>();
        List<String> unplaced = new ArrayList<>();
        int conflictsAvoided = 0;

        for (String group : groups) {
            for (int i = 0; i < subjects.size(); i++) {
                String subject = subjects.get(i).trim();
                String professor = profs.get((i + groups.indexOf(group)) % profs.size()).trim();
                String sessionType = inferSessionType(subject);

                Schedule bestCandidate = null;
                int bestScore = Integer.MIN_VALUE;

                for (String day : days) {
                    for (int tIdx = 0; tIdx < timeSlots.size(); tIdx++) {
                        String time = timeSlots.get(tIdx);
                        for (Room room : rooms) {
                            Schedule candidate = new Schedule();
                            candidate.setProfessorName(professor);
                            candidate.setSubject(subject);
                            candidate.setCourseCode(inferCourseCode(subject, i));
                            candidate.setSessionType(sessionType);
                            candidate.setDepartment("Computer Science");
                            candidate.setGroupName(group);
                            candidate.setDay(day);
                            candidate.setTime(time);
                            candidate.setRoomNumber(room.getRoomNumber());
                            candidate.setStatus("PUBLISHED");
                            candidate.setCreatedBy("AI_ENGINE");

                            List<String> conflicts = conflictService.detectConflicts(candidate, null);
                            if (!conflicts.isEmpty()) {
                                conflictsAvoided += conflicts.size();
                                continue;
                            }

                            int score = 100;
                            if (respectRoomTypes) {
                                if (sessionType.equalsIgnoreCase(room.getRoomType())) score += 35;
                                else if ("LAB".equals(sessionType) && !"LAB".equalsIgnoreCase(room.getRoomType())) score -= 30;
                            }
                            if (balanceDailyLoad) {
                                int gLoad = groupDayCount.getOrDefault(group + "|" + day, 0);
                                int pLoad = profDayCount.getOrDefault(professor + "|" + day, 0);
                                score -= (gLoad * 14);
                                score -= (pLoad * 10);
                            }
                            if (avoidSameSubject && groupDaySubject.contains(group + "|" + day + "|" + subject)) {
                                score -= 25;
                            }
                            // Slight preference for prime morning hours for core lectures
                            if ("LECTURE".equals(sessionType) && tIdx <= 3) score += 8;
                            if ("LAB".equals(sessionType) && tIdx >= 2) score += 6;

                            if (score > bestScore) {
                                bestScore = score;
                                bestCandidate = candidate;
                            }
                        }
                    }
                }

                if (bestCandidate != null) {
                    Schedule saved = scheduleRepository.save(bestCandidate);
                    generatedSchedules.add(saved);
                    groupDayCount.merge(group + "|" + saved.getDay(), 1, Integer::sum);
                    profDayCount.merge(professor + "|" + saved.getDay(), 1, Integer::sum);
                    groupDaySubject.add(group + "|" + saved.getDay() + "|" + subject);
                } else {
                    unplaced.add(subject + " (" + group + " / " + professor + ")");
                }
            }
        }

        int requestedCount = groups.size() * subjects.size();
        int generatedCount = generatedSchedules.size();
        int placementRate = requestedCount == 0 ? 100 : (int) Math.round((generatedCount * 100.0) / requestedCount);
        int loadBalanceScore = computeLoadBalanceScore(days, generatedSchedules);

        auditService.logAction(actorUsername, "AI_GENERATE_TIMETABLE", "AI_ENGINE", null,
                "AI Timetable Optimizer generated " + generatedCount + "/" + requestedCount + " conflict-free slots (Balance: " + loadBalanceScore + "%).");

        if (notificationService != null && generatedCount > 0) {
            notificationService.sendNotification("ALL", "AI Timetable Generated",
                    "AI Engine scheduled " + generatedCount + " clash-free sessions across " + groups.size() + " sections.",
                    "AI_OPTIMIZATION");
        }
        if (realtimeEventService != null) {
            realtimeEventService.broadcast("AI_GENERATED", Map.of("generatedCount", generatedCount));
        }

        List<String> insights = new ArrayList<>();
        insights.add("Evaluated room-type affinity (" + (respectRoomTypes ? "Labs matched to Lab rooms" : "Flexible rooms") + ").");
        insights.add("Avoided " + conflictsAvoided + " potential faculty, room, and section clashes during search.");
        insights.add("Weekly load balance score achieved: " + loadBalanceScore + "%.");
        if (!unplaced.isEmpty()) {
            insights.add(unplaced.size() + " session(s) could not be placed due to saturated slots.");
        }

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("generatedCount", generatedCount);
        response.put("requestedCount", requestedCount);
        response.put("placementRate", placementRate);
        response.put("loadBalanceScore", loadBalanceScore);
        response.put("conflictsAvoided", conflictsAvoided);
        response.put("unplaced", unplaced);
        response.put("insights", insights);
        response.put("schedules", generatedSchedules);
        response.put("message", "🤖 AI Timetable Engine generated " + generatedCount + " conflict-free classes (" + placementRate + "% placement)!");

        return response;
    }

    private int computeLoadBalanceScore(List<String> days, List<Schedule> schedules) {
        if (schedules.isEmpty()) return 100;
        Map<String, Integer> counts = new HashMap<>();
        for (String d : days) counts.put(d, 0);
        for (Schedule s : schedules) counts.merge(s.getDay(), 1, Integer::sum);
        int max = Collections.max(counts.values());
        int min = Collections.min(counts.values());
        int spread = max - min;
        return Math.max(55, 100 - (spread * 9));
    }

    public Map<String, Object> suggestBestSlots(String subject, String professorName, String groupName, String sessionType, Long excludeId) {
        String prof = (professorName != null && !professorName.isBlank()) ? professorName.trim() : "Dr. Uday Kumar";
        String group = (groupName != null && !groupName.isBlank()) ? groupName.trim() : "Group A";
        String subj = (subject != null && !subject.isBlank()) ? subject.trim() : "Academic Session";
        String type = (sessionType != null && !sessionType.isBlank()) ? sessionType.trim() : inferSessionType(subj);

        List<Room> rooms = resolveAvailableRooms(null);
        List<Schedule> existingAll = scheduleRepository.findAll();

        Map<String, Integer> profDayLoad = new HashMap<>();
        Map<String, Integer> groupDayLoad = new HashMap<>();
        for (Schedule s : existingAll) {
            if ("REJECTED".equalsIgnoreCase(s.getStatus())) continue;
            if (prof.equalsIgnoreCase(s.getProfessorName())) profDayLoad.merge(s.getDay(), 1, Integer::sum);
            if (group.equalsIgnoreCase(s.getGroupName())) groupDayLoad.merge(s.getDay(), 1, Integer::sum);
        }

        List<Map<String, Object>> candidates = new ArrayList<>();
        int conflictBlocked = 0;

        for (String day : DEFAULT_DAYS) {
            for (int tIdx = 0; tIdx < DEFAULT_SLOTS.size(); tIdx++) {
                String time = DEFAULT_SLOTS.get(tIdx);
                for (Room room : rooms) {
                    Schedule probe = new Schedule();
                    probe.setSubject(subj);
                    probe.setProfessorName(prof);
                    probe.setGroupName(group);
                    probe.setDay(day);
                    probe.setTime(time);
                    probe.setRoomNumber(room.getRoomNumber());

                    List<String> conflicts = conflictService.detectConflicts(probe, excludeId);
                    if (!conflicts.isEmpty()) {
                        conflictBlocked++;
                        continue;
                    }

                    int score = 72;
                    List<String> reasons = new ArrayList<>();

                    if (type.equalsIgnoreCase(room.getRoomType())) {
                        score += 14;
                        reasons.add("Ideal " + room.getRoomType() + " room (" + room.getCapacity() + " seats)");
                    } else if ("LAB".equalsIgnoreCase(type)) {
                        score -= 18;
                    }

                    int pLoad = profDayLoad.getOrDefault(day, 0);
                    int gLoad = groupDayLoad.getOrDefault(day, 0);
                    if (pLoad == 0) {
                        score += 8;
                        reasons.add("Faculty has zero load on " + day);
                    } else if (pLoad <= 1) {
                        score += 5;
                        reasons.add("Light faculty load (" + pLoad + " class on " + day + ")");
                    } else {
                        score -= (pLoad * 5);
                    }

                    if (gLoad <= 1) {
                        score += 6;
                        reasons.add(group + " schedule stays balanced");
                    } else {
                        score -= (gLoad * 4);
                    }

                    if (tIdx <= 2) {
                        score += 4;
                        reasons.add("High-focus morning academic block");
                    }

                    score = Math.max(40, Math.min(99, score));
                    if (reasons.isEmpty()) reasons.add("100% clash-free room & faculty availability");

                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("day", day);
                    item.put("time", time);
                    item.put("roomNumber", room.getRoomNumber());
                    item.put("roomType", room.getRoomType());
                    item.put("building", room.getBuilding());
                    item.put("capacity", room.getCapacity());
                    item.put("score", score);
                    item.put("reason", String.join(" • ", reasons));
                    candidates.add(item);
                }
            }
        }

        candidates.sort((a, b) -> Integer.compare((Integer) b.get("score"), (Integer) a.get("score")));
        List<Map<String, Object>> top = candidates.size() > 6 ? candidates.subList(0, 6) : candidates;

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("recommendations", top);
        result.put("totalFreeCombinations", candidates.size());
        result.put("conflictsAvoided", conflictBlocked);
        result.put("inferredSessionType", type);
        return result;
    }

    public Map<String, Object> getHealthInsights() {
        List<Schedule> all = scheduleRepository.findAll();
        List<Room> rooms = resolveAvailableRooms(null);
        List<Schedule> active = all.stream().filter(s -> !"REJECTED".equalsIgnoreCase(s.getStatus())).toList();

        int conflicts = 0;
        Map<String, Integer> dayCounts = new LinkedHashMap<>();
        for (String d : DEFAULT_DAYS) dayCounts.put(d, 0);

        Map<String, Integer> profCounts = new HashMap<>();
        Map<String, Integer> roomCounts = new HashMap<>();
        Map<String, List<Integer>> groupDaySlotIndices = new HashMap<>();

        for (Schedule s : active) {
            if (!conflictService.detectConflicts(s, s.getId()).isEmpty()) conflicts++;
            dayCounts.merge(s.getDay(), 1, Integer::sum);
            profCounts.merge(s.getProfessorName(), 1, Integer::sum);
            roomCounts.merge(s.getRoomNumber(), 1, Integer::sum);
            int idx = DEFAULT_SLOTS.indexOf(s.getTime());
            if (idx >= 0) {
                groupDaySlotIndices.computeIfAbsent(s.getGroupName() + "|" + s.getDay(), k -> new ArrayList<>()).add(idx);
            }
        }

        String busiestDay = dayCounts.entrySet().stream().max(Map.Entry.comparingByValue()).map(Map.Entry::getKey).orElse("Monday");
        String quietestDay = dayCounts.entrySet().stream().min(Map.Entry.comparingByValue()).map(Map.Entry::getKey).orElse("Friday");

        List<String> recommendations = new ArrayList<>();
        if (conflicts > 0) {
            recommendations.add("Resolve " + conflicts + " active scheduling conflict(s) detected in Master Timetable.");
        } else {
            recommendations.add("Zero timetable clashes detected across all active rooms, sections, and faculty.");
        }

        int maxDay = dayCounts.getOrDefault(busiestDay, 0);
        int minDay = dayCounts.getOrDefault(quietestDay, 0);
        if (maxDay - minDay >= 3) {
            recommendations.add("Day load skew detected: " + busiestDay + " has " + maxDay + " sessions while " + quietestDay + " has " + minDay + ". Consider rebalancing to " + quietestDay + ".");
        }

        List<String> underutilizedRooms = new ArrayList<>();
        for (Room r : rooms) {
            int used = roomCounts.getOrDefault(r.getRoomNumber(), 0);
            if (used <= 1) underutilizedRooms.add(r.getRoomNumber());
        }
        if (!underutilizedRooms.isEmpty()) {
            recommendations.add("Underutilized facilities (" + String.join(", ", underutilizedRooms) + ") have open capacity for labs or makeup lectures.");
        }

        long pendingCount = active.stream().filter(s -> "PENDING_APPROVAL".equalsIgnoreCase(s.getStatus())).count();
        if (pendingCount > 0) {
            recommendations.add(pendingCount + " faculty schedule request(s) are awaiting HOD approval.");
        }

        int consecutiveWarnings = 0;
        for (Map.Entry<String, List<Integer>> e : groupDaySlotIndices.entrySet()) {
            List<Integer> slots = e.getValue();
            Collections.sort(slots);
            int streak = 1;
            for (int i = 1; i < slots.size(); i++) {
                if (slots.get(i) == slots.get(i - 1) + 1) streak++;
                else streak = 1;
                if (streak >= 3) {
                    consecutiveWarnings++;
                    break;
                }
            }
        }
        if (consecutiveWarnings > 0) {
            recommendations.add(consecutiveWarnings + " student section-day(s) have 3+ back-to-back sessions; consider adding study breaks.");
        }

        int healthScore = Math.max(50, Math.min(100, 100 - (conflicts * 15) - Math.max(0, (maxDay - minDay - 2) * 4) - (consecutiveWarnings * 5)));

        Map<String, Object> insights = new LinkedHashMap<>();
        insights.put("healthScore", healthScore);
        insights.put("totalActiveSessions", active.size());
        insights.put("conflictCount", conflicts);
        insights.put("pendingCount", pendingCount);
        insights.put("busiestDay", busiestDay + " (" + maxDay + ")");
        insights.put("quietestDay", quietestDay + " (" + minDay + ")");
        insights.put("facultyWorkload", profCounts);
        insights.put("underutilizedRooms", underutilizedRooms);
        insights.put("recommendations", recommendations);
        return insights;
    }

    public Map<String, Object> askAcademicAssistant(String rawQuery, String username, String role) {
        String q = rawQuery != null ? rawQuery.trim() : "";
        String lower = q.toLowerCase();

        List<Schedule> all = scheduleRepository.findAll();
        List<Schedule> active = all.stream().filter(s -> !"REJECTED".equalsIgnoreCase(s.getStatus())).toList();
        List<Room> rooms = resolveAvailableRooms(null);
        List<User> faculty = userRepository != null ? userRepository.findByRole("PROFESSOR") : Collections.emptyList();

        String matchedDay = DEFAULT_DAYS.stream().filter(d -> lower.contains(d.toLowerCase())).findFirst().orElse(null);
        String matchedTime = DEFAULT_SLOTS.stream().filter(t -> lower.contains(t.toLowerCase()) || lower.contains(t.replace(":00 ", "").toLowerCase())).findFirst().orElse(null);
        String matchedGroup = Arrays.asList("Group A", "Group B", "Group C").stream()
                .filter(g -> lower.contains(g.toLowerCase())).findFirst().orElse(null);

        String matchedProf = null;
        for (Schedule s : active) {
            if (s.getProfessorName() != null) {
                String[] parts = s.getProfessorName().toLowerCase().replace("dr.", "").replace("prof.", "").trim().split("\\s+");
                for (String p : parts) {
                    if (p.length() >= 3 && lower.contains(p)) {
                        matchedProf = s.getProfessorName();
                        break;
                    }
                }
            }
            if (matchedProf != null) break;
        }
        if (matchedProf == null) {
            for (User u : faculty) {
                if (u.getFullName() != null && lower.contains(u.getFullName().toLowerCase())) {
                    matchedProf = u.getFullName();
                    break;
                }
            }
        }

        List<String> highlights = new ArrayList<>();
        String reply;

        if (lower.contains("room") || lower.contains("lab") || lower.contains("free") && !lower.contains("prof") && matchedProf == null) {
            String targetDay = matchedDay != null ? matchedDay : "Monday";
            String targetTime = matchedTime != null ? matchedTime : "10:00 AM";
            Set<String> busyRooms = new HashSet<>();
            for (Schedule s : active) {
                if (targetDay.equalsIgnoreCase(s.getDay()) && targetTime.equalsIgnoreCase(s.getTime())) {
                    busyRooms.add(s.getRoomNumber().toLowerCase());
                }
            }
            List<Room> freeRooms = rooms.stream()
                    .filter(r -> !busyRooms.contains(r.getRoomNumber().toLowerCase()))
                    .toList();

            reply = "Found " + freeRooms.size() + " available facility/facilities on " + targetDay + " at " + targetTime + ":";
            for (Room r : freeRooms) {
                highlights.add(r.getRoomNumber() + " (" + r.getRoomType() + " • " + r.getBuilding() + " • " + r.getCapacity() + " seats)");
            }
        } else if (lower.contains("pending") || lower.contains("approval")) {
            List<Schedule> pending = active.stream().filter(s -> "PENDING_APPROVAL".equalsIgnoreCase(s.getStatus())).toList();
            if (pending.isEmpty()) {
                reply = "All faculty timetable requests are up to date! There are currently 0 pending approvals.";
            } else {
                reply = "There are " + pending.size() + " timetable request(s) awaiting HOD review:";
                for (Schedule s : pending) {
                    highlights.add(s.getSubject() + " (" + s.getGroupName() + ") by " + s.getProfessorName() + " — " + s.getDay() + " @ " + s.getTime());
                }
            }
        } else if (lower.contains("makeup") || lower.contains("extra") || lower.contains("suggest") || lower.contains("recommend")) {
            String prof = matchedProf != null ? matchedProf : "Dr. Uday Kumar";
            String grp = matchedGroup != null ? matchedGroup : "Group A";
            Map<String, Object> rec = suggestBestSlots("Makeup / Extra Lecture", prof, grp, "LECTURE", null);
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> recs = (List<Map<String, Object>>) rec.get("recommendations");
            reply = "Top AI-recommended clash-free slots for " + prof + " (" + grp + "):";
            for (int i = 0; i < Math.min(4, recs.size()); i++) {
                Map<String, Object> r = recs.get(i);
                highlights.add(r.get("day") + " @ " + r.get("time") + " in " + r.get("roomNumber") + " (" + r.get("score") + "% match) — " + r.get("reason"));
            }
        } else if (matchedProf != null || lower.contains("workload") || lower.contains("faculty")) {
            if (matchedProf != null) {
                String finalProf = matchedProf;
                List<Schedule> profSlots = active.stream().filter(s -> finalProf.equalsIgnoreCase(s.getProfessorName())).toList();
                reply = finalProf + " currently has " + profSlots.size() + " scheduled session(s) this week:";
                for (Schedule s : profSlots) {
                    highlights.add(s.getDay() + " @ " + s.getTime() + " — " + s.getSubject() + " (" + s.getGroupName() + ", " + s.getRoomNumber() + ") [" + s.getStatus() + "]");
                }
                if (highlights.isEmpty()) highlights.add("No sessions assigned yet this term.");
            } else {
                Map<String, Long> load = new LinkedHashMap<>();
                for (Schedule s : active) load.merge(s.getProfessorName(), 1L, Long::sum);
                reply = "Faculty weekly teaching load across " + load.size() + " active professors:";
                load.forEach((p, c) -> highlights.add(p + ": " + c + " session(s)/week"));
            }
        } else if (matchedGroup != null) {
            String finalGroup = matchedGroup;
            List<Schedule> groupSlots = active.stream().filter(s -> finalGroup.equalsIgnoreCase(s.getGroupName())).toList();
            reply = finalGroup + " has " + groupSlots.size() + " weekly academic sessions:";
            for (Schedule s : groupSlots) {
                highlights.add(s.getDay() + " @ " + s.getTime() + " — " + s.getSubject() + " with " + s.getProfessorName() + " in " + s.getRoomNumber());
            }
        } else {
            Map<String, Object> health = getHealthInsights();
            reply = "Academic Timetable Health Score is " + health.get("healthScore") + "/100 across " + health.get("totalActiveSessions")
                    + " active sessions (" + health.get("conflictCount") + " conflicts). Busiest day: " + health.get("busiestDay") + ".";
            @SuppressWarnings("unchecked")
            List<String> recs = (List<String>) health.get("recommendations");
            highlights.addAll(recs);
        }

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("query", q);
        res.put("reply", reply);
        res.put("highlights", highlights);
        res.put("suggestedPrompts", Arrays.asList(
                "Which rooms are free on Monday at 10:00 AM?",
                "Show faculty weekly schedule",
                "Recommend a makeup class for Group A",
                "Summarize department timetable health",
                "Show pending approval requests"
        ));
        return res;
    }

    /** Recommends clash-free faculty substitutes available on the specified day and time slot. */
    public Map<String, Object> suggestSubstituteFaculty(String day, String time, String absentProfessor) {
        String targetDay = (day != null && !day.isBlank()) ? day.trim() : "Monday";
        String targetTime = (time != null && !time.isBlank()) ? time.trim() : "10:00 AM";
        String absent = absentProfessor != null ? absentProfessor.trim() : "";

        List<Schedule> active = scheduleRepository.findAll().stream()
                .filter(s -> !"REJECTED".equalsIgnoreCase(s.getStatus()))
                .toList();

        Set<String> busyAtSlot = new HashSet<>();
        Map<String, Long> dayLoad = new HashMap<>();
        for (Schedule s : active) {
            if (targetDay.equalsIgnoreCase(s.getDay())) {
                if (s.getProfessorName() != null) {
                    dayLoad.merge(s.getProfessorName().trim().toLowerCase(), 1L, Long::sum);
                }
                if (targetTime.equalsIgnoreCase(s.getTime()) && s.getProfessorName() != null) {
                    busyAtSlot.add(s.getProfessorName().trim().toLowerCase());
                }
            }
        }

        List<User> facultyUsers = userRepository != null ? userRepository.findByRole("PROFESSOR") : Collections.emptyList();
        List<Map<String, Object>> candidates = new ArrayList<>();
        for (User u : facultyUsers) {
            String fullName = u.getFullName() != null ? u.getFullName().trim() : "";
            if (fullName.isEmpty() || (!absent.isEmpty() && fullName.equalsIgnoreCase(absent))) continue;
            if (busyAtSlot.contains(fullName.toLowerCase())) continue;

            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", u.getId());
            item.put("username", u.getUsername());
            item.put("fullName", fullName);
            item.put("email", u.resolveContactEmail());
            item.put("department", u.getDepartment() != null ? u.getDepartment() : "Computer Science");
            item.put("dayLoad", dayLoad.getOrDefault(fullName.toLowerCase(), 0L));
            candidates.add(item);
        }

        candidates.sort(Comparator.comparingLong(c -> ((Number) c.get("dayLoad")).longValue()));

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("day", targetDay);
        result.put("time", targetTime);
        result.put("absentProfessor", absent);
        result.put("availableSubstitutes", candidates);
        return result;
    }
}
