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
}
