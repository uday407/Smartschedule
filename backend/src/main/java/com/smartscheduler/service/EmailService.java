package com.smartscheduler.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

@Service
public class EmailService {

    private static final Logger log = LoggerFactory.getLogger(EmailService.class);
    private static final ObjectMapper MAPPER = new ObjectMapper();

    @Autowired(required = false)
    private JavaMailSender mailSender;

    @Value("${spring.mail.host:smtp.gmail.com}")
    private String mailHost;

    @Value("${spring.mail.port:587}")
    private int mailPort;

    @Value("${spring.mail.username:}")
    private String fromEmail;

    @Value("${RESEND_API_KEY:}")
    private String resendApiKey;

    @Value("${RESEND_FROM:onboarding@resend.dev}")
    private String resendFrom;

    @Value("${BREVO_API_KEY:}")
    private String brevoApiKey;

    private volatile String lastStatus = "IDLE";
    private volatile String lastRecipient = "";
    private volatile String lastAttemptAt = "";
    private volatile String lastError = "";
    private final AtomicInteger totalSentCount = new AtomicInteger(0);

    @Async
    public void sendScheduleNotification(String toEmail, String subject, String content) {
        dispatchInternal(toEmail, subject, content);
    }

    @Async
    public void sendVerificationCode(String toEmail, String code) {
        sendVerificationCodeSync(toEmail, code);
    }

    public boolean sendVerificationCodeSync(String toEmail, String code) {
        if (toEmail == null || !toEmail.contains("@")) {
            lastStatus = "IN_APP_FALLBACK";
            lastError = "No email address on account; using In-App OTP.";
            return false;
        }
        String subject = "🔒 SmartScheduler-Plus: Your Email Verification Code";
        String content = "Welcome to SmartScheduler-Plus by NALLA UDAYKUMAR!\n\n" +
                "Your 6-digit email verification code is: " + code + "\n\n" +
                "This code will expire in 15 minutes. If you did not request this code, please ignore this email.";

        log.info("🔑 [Email Verification Dispatch] Code '{}' generated for '{}'", code, toEmail);
        return dispatchInternal(toEmail, subject, content);
    }

    @Async
    public void sendPasswordResetOtp(String toEmail, String code) {
        sendPasswordResetOtpSync(toEmail, code);
    }

    public boolean sendPasswordResetOtpSync(String toEmail, String code) {
        if (toEmail == null || !toEmail.contains("@")) {
            lastStatus = "IN_APP_FALLBACK";
            lastError = "No email address on account; using In-App OTP.";
            return false;
        }
        String subject = "🔐 SmartScheduler-Plus: Password Reset OTP Code";
        String content = "You requested a password reset for your SmartScheduler-Plus account.\n\n" +
                "Your 6-digit Password Reset OTP is: " + code + "\n\n" +
                "This code expires in 15 minutes. If you did not request a password reset, please ignore this email.";

        log.info("🔐 [Password Reset OTP] Code generated for '{}'", toEmail);
        return dispatchInternal(toEmail, subject, content);
    }

    public Map<String, Object> sendTestEmailSync(String toEmail) {
        String target = (toEmail != null && toEmail.contains("@")) ? toEmail.trim() : fromEmail;
        String subject = "🎓 SmartScheduler-Plus — Email Delivery Test";
        String body = "This is a live email diagnostic verification from SmartScheduler-Plus by NALLA UDAYKUMAR.\n" +
                "Timestamp: " + Instant.now() + "\n" +
                "Host: " + mailHost + ":" + mailPort;

        boolean ok = dispatchInternal(target, subject, body);
        return Map.of(
                "sent", ok,
                "status", lastStatus,
                "recipient", lastRecipient,
                "message", ok
                        ? "✅ Test email delivered successfully to " + lastRecipient
                        : "⚠️ Email dispatch failed: " + lastError
        );
    }

    private String resolveBrevoKey() {
        if (brevoApiKey != null && !brevoApiKey.isBlank()) return brevoApiKey.trim();
        String envKey = System.getenv("BREVO_API_KEY");
        return (envKey != null && !envKey.isBlank()) ? envKey.trim() : "";
    }

    private String resolveResendKey() {
        if (resendApiKey != null && !resendApiKey.isBlank()) return resendApiKey.trim();
        String envKey = System.getenv("RESEND_API_KEY");
        return (envKey != null && !envKey.isBlank()) ? envKey.trim() : "";
    }

    private boolean dispatchViaResend(String recipient, String subject, String content) {
        String key = resolveResendKey();
        if (key.isEmpty()) return false;
        try {
            String payload = MAPPER.writeValueAsString(Map.of(
                    "from", resendFrom,
                    "to", List.of(recipient),
                    "subject", subject,
                    "text", content
            ));
            HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.resend.com/emails"))
                    .timeout(Duration.ofSeconds(6))
                    .header("Authorization", "Bearer " + key)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(payload))
                    .build();
            HttpResponse<String> res = client.send(req, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() >= 200 && res.statusCode() < 300) {
                lastStatus = "SENT_RESEND_HTTPS";
                lastError = "";
                totalSentCount.incrementAndGet();
                log.info("✅ [Resend HTTPS] Sent email to '{}'", recipient);
                return true;
            }
            lastError = "Resend HTTP " + res.statusCode() + ": " + res.body();
            log.warn("⚠️ [Resend HTTPS Failed] {}", lastError);
        } catch (Exception ex) {
            lastError = ex.getMessage();
            log.warn("⚠️ [Resend HTTPS Error] {}", ex.getMessage());
        }
        return false;
    }

    private boolean dispatchViaBrevo(String recipient, String subject, String content) {
        String key = resolveBrevoKey();
        if (key.isEmpty()) return false;
        try {
            String envSender = System.getenv("SPRING_MAIL_USERNAME");
            String sender = (envSender != null && envSender.contains("@")) ? envSender.trim()
                    : ((fromEmail != null && fromEmail.contains("@")) ? fromEmail.trim() : "noreply@smartscheduler.com");
            String payload = MAPPER.writeValueAsString(Map.of(
                    "sender", Map.of("name", "SmartScheduler-Plus", "email", sender),
                    "to", List.of(Map.of("email", recipient)),
                    "subject", subject,
                    "textContent", content
            ));
            HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.brevo.com/v3/smtp/email"))
                    .timeout(Duration.ofSeconds(6))
                    .header("api-key", key)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(payload))
                    .build();
            HttpResponse<String> res = client.send(req, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() >= 200 && res.statusCode() < 300) {
                lastStatus = "SENT_BREVO_HTTPS";
                lastError = "";
                totalSentCount.incrementAndGet();
                log.info("✅ [Brevo HTTPS] Sent email to '{}'", recipient);
                return true;
            }
            lastError = "Brevo HTTP " + res.statusCode() + ": " + res.body();
            log.warn("⚠️ [Brevo HTTPS Failed] {}", lastError);
        } catch (Exception ex) {
            lastError = ex.getMessage();
            log.warn("⚠️ [Brevo HTTPS Error] {}", ex.getMessage());
        }
        return false;
    }

    private boolean dispatchInternal(String toEmail, String subject, String content) {
        String recipient = (toEmail != null && toEmail.contains("@")) ? toEmail.trim() : fromEmail;
        lastRecipient = recipient != null ? recipient : "";
        lastAttemptAt = Instant.now().toString();

        if (recipient == null || !recipient.contains("@")) {
            lastStatus = "NOT_CONFIGURED";
            lastError = "Recipient email address is invalid.";
            return false;
        }

        // 1. Prefer HTTPS Email APIs (never blocked on Render Free Tier)
        if (dispatchViaResend(recipient, subject, content)) return true;
        if (dispatchViaBrevo(recipient, subject, content)) return true;

        // 2. Fallback to SMTP (with 3.5s fast timeout)
        log.info("📧 [Email SMTP Dispatch] Target: '{}' | Subject: '{}'", recipient, subject);
        if (mailSender != null && fromEmail != null && !fromEmail.trim().isEmpty()) {
            try {
                if (mailSender instanceof JavaMailSenderImpl impl) {
                    impl.testConnection();
                }
                SimpleMailMessage message = new SimpleMailMessage();
                message.setFrom(fromEmail);
                message.setTo(recipient);
                message.setSubject(subject);
                message.setText(content);
                mailSender.send(message);
                lastStatus = "SENT";
                lastError = "";
                totalSentCount.incrementAndGet();
                log.info("✅ [Email Sent Successfully] Sent email to '{}'", recipient);
                return true;
            } catch (Exception e) {
                lastStatus = "FAILED";
                lastError = e.getMessage() != null ? e.getMessage() : "SMTP timeout or blocked port 587";
                log.warn("⚠️ [Email Dispatch Warning] Failed to send email to {}: {}", recipient, lastError);
                return false;
            }
        } else {
            lastStatus = "NOT_CONFIGURED";
            lastError = "JavaMailSender or sender email not configured.";
            return false;
        }
    }

    public Map<String, Object> getEmailStatus() {
        Map<String, Object> status = new LinkedHashMap<>();
        boolean httpsConfigured = !resolveResendKey().isEmpty() || !resolveBrevoKey().isEmpty();
        String envSender = System.getenv("SPRING_MAIL_USERNAME");
        String effectiveSender = (envSender != null && !envSender.isBlank()) ? envSender.trim() : (fromEmail != null ? fromEmail : "");
        status.put("configured", httpsConfigured || (mailSender != null && !effectiveSender.isBlank()));
        status.put("httpsProviderActive", httpsConfigured);
        status.put("brevoActive", !resolveBrevoKey().isEmpty());
        status.put("host", mailHost);
        status.put("port", mailPort);
        status.put("senderEmail", effectiveSender);
        status.put("totalSentCount", totalSentCount.get());
        status.put("lastStatus", lastStatus);
        status.put("lastRecipient", lastRecipient);
        status.put("lastAttemptAt", lastAttemptAt);
        status.put("lastError", lastError);
        return status;
    }
}
