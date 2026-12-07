package com.smartscheduler;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
public class BackendIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private com.smartscheduler.repository.UserRepository userRepository;

    private String loginAndGetToken(String username, String password) throws Exception {
        String body = String.format("{\"username\":\"%s\",\"password\":\"%s\"}", username, password);
        MvcResult res = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token", not(emptyOrNullString())))
                .andReturn();
        JsonNode node = objectMapper.readTree(res.getResponse().getContentAsString());
        return node.get("token").asText();
    }

    @Test
    public void testRbacAndPrivacyEnforcement() throws Exception {
        // Unauthenticated requests to protected endpoints are rejected
        mockMvc.perform(get("/api/schedules")).andExpect(status().isForbidden());

        // Invalid login returns clean 401 Unauthorized (not 500)
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"admin\",\"password\":\"wrongpass\"}"))
                .andExpect(status().isUnauthorized());

        // Student login works via BCrypt and enforces privacy + RBAC
        String studentToken = loginAndGetToken("student", "123");

        mockMvc.perform(get("/api/audit-logs")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/backup/export")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/schedules")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].professorEmail", is("protected@campus.edu")));
    }

    @Test
    public void testHodBackupEmailStatusAndAiEndpoints() throws Exception {
        String hodToken = loginAndGetToken("admin", "admin123");

        // Email diagnostics status
        mockMvc.perform(get("/api/email/status")
                        .header("Authorization", "Bearer " + hodToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.configured", is(true)))
                .andExpect(jsonPath("$.host", is("smtp.gmail.com")));

        // Backup export & restore
        MvcResult exportRes = mockMvc.perform(get("/api/backup/export")
                        .header("Authorization", "Bearer " + hodToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version", is("2.0")))
                .andExpect(jsonPath("$.rooms", not(empty())))
                .andReturn();

        mockMvc.perform(post("/api/backup/restore?replaceExisting=false")
                        .header("Authorization", "Bearer " + hodToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(exportRes.getResponse().getContentAsString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success", is(true)));

        // AI Health & Assistant
        mockMvc.perform(get("/api/ai/health-insights")
                        .header("Authorization", "Bearer " + hodToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.healthScore", greaterThanOrEqualTo(50)));

        mockMvc.perform(post("/api/ai/assistant")
                        .header("Authorization", "Bearer " + hodToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"query\":\"Which rooms are free on Monday at 10:00 AM?\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply", containsString("available")));
    }

    @Test
    public void testForgotPasswordAndResetWithOtp() throws Exception {
        mockMvc.perform(post("/api/auth/forgot-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"uday\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success", is(true)));

        com.smartscheduler.entity.User u = userRepository.findByUsernameIgnoreCase("uday").orElseThrow();
        org.junit.jupiter.api.Assertions.assertNotNull(u.getVerificationCode());

        String resetBody = String.format(
                "{\"username\":\"uday\",\"code\":\"%s\",\"newPassword\":\"newpass123\"}",
                u.getVerificationCode());

        mockMvc.perform(post("/api/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(resetBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success", is(true)));

        // Verify login works with the new BCrypt password, then restore original '123'
        loginAndGetToken("uday", "newpass123");

        mockMvc.perform(post("/api/auth/forgot-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"uday\"}"))
                .andExpect(status().isOk());
        String code2 = userRepository.findByUsernameIgnoreCase("uday").orElseThrow().getVerificationCode();
        mockMvc.perform(post("/api/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(String.format("{\"username\":\"uday\",\"code\":\"%s\",\"newPassword\":\"123\"}", code2)))
                .andExpect(status().isOk());
    }

    @Test
    public void testProfileReadAndUpdateForAllRoles() throws Exception {
        for (String[] creds : new String[][]{{"student", "123"}, {"uday", "123"}, {"admin", "admin123"}}) {
            String token = loginAndGetToken(creds[0], creds[1]);

            mockMvc.perform(get("/api/auth/profile")
                            .header("Authorization", "Bearer " + token))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.username", is(creds[0])));

            String payload = String.format(
                    "{\"mobile\":\"+91 98765 11111\",\"email\":\"%s@campus.edu\",\"department\":\"Computer Science\",\"section\":\"Group B\"}",
                    creds[0]);

            mockMvc.perform(put("/api/auth/profile")
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(payload))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success", is(true)))
                    .andExpect(jsonPath("$.data.mobile", is("+91 98765 11111")))
                    .andExpect(jsonPath("$.data.email", is(creds[0] + "@campus.edu")));

            // Verify login & forgot-password OTP work using the updated Contact Email
            loginAndGetToken(creds[0] + "@campus.edu", creds[1]);
            mockMvc.perform(post("/api/auth/forgot-password")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(String.format("{\"username\":\"%s@campus.edu\"}", creds[0])))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success", is(true)));
        }
    }

    @Test
    public void testAdminGovernanceAndRoleSpecificGroups() throws Exception {
        String adminToken = loginAndGetToken("admin", "admin123");
        String studentToken = loginAndGetToken("student", "123");

        // Public self-registration cannot escalate to HOD / ADMIN
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"rogue.hod\",\"fullName\":\"Rogue User\",\"password\":\"pass123\",\"role\":\"HOD\"}"))
                .andExpect(status().isForbidden());

        // Student cannot access /api/admin/users
        mockMvc.perform(get("/api/admin/users")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isForbidden());

        // Primary Admin lists all users
        mockMvc.perform(get("/api/admin/users")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].username", is("admin")))
                .andExpect(jsonPath("$[0].isPrimaryAdmin", is(true)));

        // Creating a new HOD / Admin strips any student group/section
        mockMvc.perform(post("/api/admin/users")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"subadmin\",\"fullName\":\"Dean Co-Admin\",\"password\":\"pass123\",\"role\":\"ADMIN\",\"department\":\"Computer Science\",\"section\":\"Group A\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success", is(true)))
                .andExpect(jsonPath("$.data.role", is("HOD")))
                .andExpect(jsonPath("$.data.section").doesNotExist())
                .andExpect(jsonPath("$.data.isPrimaryAdmin", is(false)));

        // Newly created secondary admin cannot delete Primary Admin ('admin')
        String subAdminToken = loginAndGetToken("subadmin", "pass123");
        Long primaryId = userRepository.findByUsernameIgnoreCase("admin").orElseThrow().getId();
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/admin/users/" + primaryId)
                        .header("Authorization", "Bearer " + subAdminToken))
                .andExpect(status().isForbidden());

        // Primary Admin can clean up the test secondary admin
        Long subId = userRepository.findByUsernameIgnoreCase("subadmin").orElseThrow().getId();
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/admin/users/" + subId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success", is(true)));

        // Campus config GET is public, PUT requires HOD
        mockMvc.perform(get("/api/campus-config"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.departments", not(empty())))
                .andExpect(jsonPath("$.groups", not(empty())));

        mockMvc.perform(put("/api/campus-config")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"departments\":[\"Computer Science\",\"ECE\"],\"groups\":[\"Group A\",\"Group D\"]}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(put("/api/campus-config")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"departments\":[\"Computer Science\",\"Electronics\"],\"groups\":[\"Group A\",\"Group B\",\"Group D\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.departments", hasItem("Electronics")))
                .andExpect(jsonPath("$.data.groups", hasItem("Group D")));

        // Faculty Substitute recommendation returns clash-free faculty list
        mockMvc.perform(get("/api/ai/suggest-substitute?day=Monday&time=09:00%20AM&absentProfessor=Dr.%20Uday%20Kumar")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.availableSubstitutes", not(empty())));
    }
}
