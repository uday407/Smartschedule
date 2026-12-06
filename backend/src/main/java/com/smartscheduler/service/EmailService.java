package com.smartscheduler.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

@Service
public class EmailService {

    private static final Logger log = LoggerFactory.getLogger(EmailService.class);

    @Autowired(required = false)
    private JavaMailSender mailSender;

    @Value("${spring.mail.host:smtp.gmail.com}")
    private String mailHost;

    @Value("${spring.mail.port:587}")
    private int mailPort;

    @Value("${spring.mail.username:}")
    private String fromEmail;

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
        String subject = "🔒 SmartScheduler-Plus: Your Email Verification Code";
        String content = "Welcome to SmartScheduler-Plus!\n\n" +
                "Your 6-digit email verification code is: " + code + "\n\n" +
                "This code will expire in 15 minutes. If you did not request this code, please ignore this email.";

        log.info("🔑 [Email Verification Dispatch] Code '{}' generated for '{}'", code, toEmail);
        dispatchInternal(toEmail, subject, content);
    }

    @Async
    public void sendPasswordResetOtp(String toEmail, String code) {
        String subject = "🔐 SmartScheduler Edu: Password Reset OTP Code";
        String content = "You requested a password reset for your SmartScheduler Edu account.\n\n" +
                "Your 6-digit Password Reset OTP is: " + code + "\n\n" +
                "This code expires in 15 minutes. If you did not request a password reset, please ignore this email.";

        log.info("🔐 [Password Reset OTP] Code generated for '{}'", toEmail);
        dispatchInternal(toEmail, subject, content);
    }

    public Map<String, Object> sendTestEmailSync(String toEmail) {
        String target = (toEmail != null && toEmail.contains("@")) ? toEmail.trim() : fromEmail;
        String subject = "🎓 SmartScheduler Edu — SMTP Diagnostic Test";
        String body = "This is a live SMTP diagnostic verification from SmartScheduler-Plus.\n" +
                "Timestamp: " + Instant.now() + "\n" +
                "Host: " + mailHost + ":" + mailPort;

        if (mailSender instanceof JavaMailSenderImpl impl) {
            try {
                impl.testConnection();
            } catch (Exception ex) {
                lastStatus = "FAILED";
                lastRecipient = target != null ? target : "";
                lastAttemptAt = Instant.now().toString();
                lastError = ex.getMessage();
                log.warn("⚠️ [SMTP Connection Check Failed] {}: {}", mailHost, ex.getMessage());
                return Map.of(
                        "sent", false,
                        "status", "SMTP_UNREACHABLE",
                        "recipient", lastRecipient,
                        "message", "SMTP connection failed (" + mailHost + ":" + mailPort + "): " + ex.getMessage()
                );
            }
        }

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

    private boolean dispatchInternal(String toEmail, String subject, String content) {
        String recipient = (toEmail != null && toEmail.contains("@")) ? toEmail.trim() : fromEmail;
        lastRecipient = recipient != null ? recipient : "";
        lastAttemptAt = Instant.now().toString();

        log.info("📧 [Email Dispatch] Target: '{}' (Original: '{}') | Subject: '{}'", recipient, toEmail, subject);

        if (mailSender != null && fromEmail != null && !fromEmail.trim().isEmpty() && recipient != null && recipient.contains("@")) {
            try {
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
                lastError = e.getMessage() != null ? e.getMessage() : "Unknown SMTP error";
                log.warn("⚠️ [Email Dispatch Warning] Failed to send email to {}: {}", recipient, e.getMessage());
                return false;
            }
        } else {
            lastStatus = "NOT_CONFIGURED";
            lastError = "JavaMailSender or recipient email not configured.";
            log.info("ℹ️ [In-App Notification Fallback] Recipient: {} | Subject: {}", recipient, subject);
            return false;
        }
    }

    public Map<String, Object> getEmailStatus() {
        Map<String, Object> status = new LinkedHashMap<>();
        status.put("configured", mailSender != null && fromEmail != null && !fromEmail.isBlank());
        status.put("host", mailHost);
        status.put("port", mailPort);
        status.put("senderEmail", fromEmail != null ? fromEmail : "");
        status.put("totalSentCount", totalSentCount.get());
        status.put("lastStatus", lastStatus);
        status.put("lastRecipient", lastRecipient);
        status.put("lastAttemptAt", lastAttemptAt);
        status.put("lastError", lastError);
        return status;
    }
}
