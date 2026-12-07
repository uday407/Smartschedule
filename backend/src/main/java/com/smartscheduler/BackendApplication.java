package com.smartscheduler;

import com.smartscheduler.entity.Room;
import com.smartscheduler.entity.Schedule;
import com.smartscheduler.entity.User;
import com.smartscheduler.repository.RoomRepository;
import com.smartscheduler.repository.ScheduleRepository;
import com.smartscheduler.repository.UserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.context.annotation.Bean;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Arrays;

@EnableCaching
@EnableAsync
@SpringBootApplication
public class BackendApplication {
    public static void main(String[] args) {
        configureDatasourceDialect(System.getenv("SPRING_DATASOURCE_URL"));
        SpringApplication.run(BackendApplication.class, args);
    }

    static void configureDatasourceDialect(String dbUrl) {
        String lower = dbUrl != null ? dbUrl.toLowerCase() : "";
        String driver = "org.h2.Driver";
        String dialect = "org.hibernate.dialect.H2Dialect";
        if (lower.contains("postgresql")) {
            driver = "org.postgresql.Driver";
            dialect = "org.hibernate.dialect.PostgreSQLDialect";
        } else if (lower.contains("mysql")) {
            driver = "com.mysql.cj.jdbc.Driver";
            dialect = "org.hibernate.dialect.MySQLDialect";
        }
        System.setProperty("spring.datasource.driver-class-name", driver);
        System.setProperty("spring.jpa.database-platform", dialect);
        System.setProperty("spring.jpa.properties.hibernate.dialect", dialect);
    }

    @Value("${app.seed-demo-data:false}")
    private boolean seedDemoData;

    @Value("${app.admin.initial-password:admin123}")
    private String adminInitialPassword;

    @Bean
    public CommandLineRunner initDatabase(UserRepository userRepository,
                                          ScheduleRepository scheduleRepository,
                                          RoomRepository roomRepository,
                                          PasswordEncoder passwordEncoder) {
        return args -> {
            // Bootstrap Primary Admin only if not already present (never overwrite existing password in production)
            if (userRepository.findByUsernameIgnoreCase("admin").isEmpty()) {
                User admin = new User();
                admin.setUsername("admin");
                admin.setPassword(passwordEncoder.encode(adminInitialPassword));
                admin.setFullName("Head of Department (CS)");
                admin.setRole("HOD");
                admin.setDepartment("Computer Science");
                admin.setEmail("hod.cs@university.edu");
                admin.setMobile("+91 90000 00001");
                admin.setEmailVerified(true);
                userRepository.save(admin);
                System.out.println("✅ Bootstrap: Created initial Primary Admin account ('admin').");
            }

            if (roomRepository.count() == 0) {
                roomRepository.saveAll(Arrays.asList(
                        new Room("Room 101", "CS Building", 60, "LECTURE"),
                        new Room("Room 102", "CS Building", 60, "LECTURE"),
                        new Room("Room 201", "IT Building", 75, "LECTURE"),
                        new Room("Lab A", "CS Building", 35, "LAB"),
                        new Room("Lab B", "IT Building", 35, "LAB"),
                        new Room("Auditorium 1", "Main Block", 150, "SEMINAR")
                ));
            }

            if (!seedDemoData) {
                System.out.println("🚀 Production Mode: Demo user/schedule seeding disabled.");
                return;
            }

            if (userRepository.findByUsername("uday").isEmpty()) {
                User uday = new User();
                uday.setUsername("uday");
                uday.setPassword(passwordEncoder.encode("123"));
                uday.setFullName("Dr. Uday Kumar");
                uday.setRole("PROFESSOR");
                uday.setDepartment("Computer Science");
                uday.setEmail("n.udaykumar2005@gmail.com");
                uday.setMobile("+91 90000 00002");
                uday.setEmailVerified(true);
                userRepository.save(uday);
            }

            if (userRepository.findByUsername("student").isEmpty()) {
                User student = new User();
                student.setUsername("student");
                student.setPassword(passwordEncoder.encode("123"));
                student.setFullName("Aarav Mehta (Group A)");
                student.setRole("STUDENT");
                student.setDepartment("Computer Science");
                student.setSection("Group A");
                student.setEmail("aarav.student@university.edu");
                student.setMobile("+91 90000 00003");
                student.setEmailVerified(true);
                userRepository.save(student);
            }

            if (userRepository.findByUsername("n.udaykumar2005@gmail.com").isEmpty()) {
                User prof1 = new User();
                prof1.setUsername("n.udaykumar2005@gmail.com");
                prof1.setPassword(passwordEncoder.encode("123"));
                prof1.setFullName("Dr. Uday Kumar");
                prof1.setRole("PROFESSOR");
                prof1.setDepartment("Computer Science");
                prof1.setEmailVerified(true);
                userRepository.save(prof1);
            }

            if (!userRepository.existsByUsername("srikanth.prof@university.edu")) {
                User prof2 = new User();
                prof2.setUsername("srikanth.prof@university.edu");
                prof2.setPassword(passwordEncoder.encode("123"));
                prof2.setFullName("Prof. Srikanth");
                prof2.setRole("PROFESSOR");
                prof2.setDepartment("Computer Science");
                prof2.setEmailVerified(true);
                userRepository.save(prof2);
            }

            if (!userRepository.existsByUsername("anitha.sharma@university.edu")) {
                User prof3 = new User();
                prof3.setUsername("anitha.sharma@university.edu");
                prof3.setPassword(passwordEncoder.encode("123"));
                prof3.setFullName("Dr. Anitha Sharma");
                prof3.setRole("PROFESSOR");
                prof3.setDepartment("Information Technology");
                prof3.setEmailVerified(true);
                userRepository.save(prof3);
            }

            if (!userRepository.existsByUsername("rajesh.verma@university.edu")) {
                User prof4 = new User();
                prof4.setUsername("rajesh.verma@university.edu");
                prof4.setPassword(passwordEncoder.encode("123"));
                prof4.setFullName("Dr. Rajesh Verma");
                prof4.setRole("PROFESSOR");
                prof4.setDepartment("Artificial Intelligence");
                prof4.setEmailVerified(true);
                userRepository.save(prof4);
            }

            if (scheduleRepository.count() == 0) {
                createSchedule(scheduleRepository, "Dr. Uday Kumar", "n.udaykumar2005@gmail.com", "CS301", "LECTURE", "Data Structures & Algorithms", "Monday", "09:00 AM", "Group A", "Room 101", "PUBLISHED");
                createSchedule(scheduleRepository, "Dr. Uday Kumar", "n.udaykumar2005@gmail.com", "CS302", "LAB", "Database Management Lab", "Tuesday", "10:00 AM", "Group B", "Lab A", "PUBLISHED");
                createSchedule(scheduleRepository, "Prof. Srikanth", "srikanth.prof@university.edu", "CS303", "LECTURE", "Operating Systems", "Wednesday", "11:00 AM", "Group A", "Room 102", "PUBLISHED");
                createSchedule(scheduleRepository, "Prof. Srikanth", "srikanth.prof@university.edu", "CS304", "LAB", "Computer Networks & Security Lab", "Thursday", "02:00 PM", "Group C", "Lab B", "PUBLISHED");
                createSchedule(scheduleRepository, "Dr. Anitha Sharma", "anitha.sharma@university.edu", "AI401", "LECTURE", "Advanced Machine Learning", "Monday", "11:00 AM", "Group B", "Room 201", "PUBLISHED");
                createSchedule(scheduleRepository, "Dr. Anitha Sharma", "anitha.sharma@university.edu", "AI402", "LAB", "Deep Learning & Neural Nets Lab", "Wednesday", "09:00 AM", "Group C", "Lab A", "PUBLISHED");
                createSchedule(scheduleRepository, "Dr. Rajesh Verma", "rajesh.verma@university.edu", "IT305", "LECTURE", "Web Architecture & Microservices", "Tuesday", "02:00 PM", "Group A", "Room 101", "PUBLISHED");
                createSchedule(scheduleRepository, "Dr. Rajesh Verma", "rajesh.verma@university.edu", "IT306", "LECTURE", "Cloud Computing & DevOps", "Thursday", "10:00 AM", "Group B", "Room 102", "PUBLISHED");
                createSchedule(scheduleRepository, "Dr. Uday Kumar", "n.udaykumar2005@gmail.com", "AI499", "SEMINAR", "Artificial Intelligence Capstone", "Friday", "03:00 PM", "Group A", "Room 201", "PENDING_APPROVAL");
                createSchedule(scheduleRepository, "Prof. Srikanth", "srikanth.prof@university.edu", "CS310", "LAB", "Distributed Systems Lab", "Friday", "09:00 AM", "Group B", "Lab B", "PENDING_APPROVAL");

                System.out.println("✅ Auto Setup: Seeded demo academic timetable dataset (10 class schedules).");
            }
        };
    }

    private void createSchedule(ScheduleRepository repo, String prof, String email, String courseCode, String sessionType, String subject, String day, String time, String group, String room, String status) {
        Schedule s = new Schedule();
        s.setProfessorName(prof);
        s.setProfessorEmail(email);
        s.setCourseCode(courseCode);
        s.setSessionType(sessionType);
        s.setDepartment("Computer Science");
        s.setSubject(subject);
        s.setDay(day);
        s.setTime(time);
        s.setGroupName(group);
        s.setRoomNumber(room);
        s.setStatus(status);
        s.setCreatedBy("System Seeder");
        repo.save(s);
    }
}
