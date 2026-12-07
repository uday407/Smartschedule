package com.smartscheduler.controller;

import com.smartscheduler.dto.ApiResponse;
import com.smartscheduler.dto.AuthRequest;
import com.smartscheduler.dto.AuthResponse;
import com.smartscheduler.entity.RefreshToken;
import com.smartscheduler.entity.User;
import com.smartscheduler.repository.UserRepository;
import com.smartscheduler.security.JwtTokenProvider;
import com.smartscheduler.service.AuditService;
import com.smartscheduler.service.RefreshTokenService;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import com.smartscheduler.dto.VerifyEmailRequest;
import com.smartscheduler.service.EmailService;
import java.security.Principal;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Random;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    @Autowired
    private AuthenticationManager authenticationManager;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private JwtTokenProvider tokenProvider;

    @Autowired
    private AuditService auditService;

    @Autowired
    private RefreshTokenService refreshTokenService;

    @Autowired
    private EmailService emailService;

    @Autowired(required = false)
    private org.springframework.security.crypto.password.PasswordEncoder passwordEncoder;

    @PostMapping("/login")
    public ResponseEntity<AuthResponse> login(@Valid @RequestBody AuthRequest loginRequest) {
        String cleanUsername = loginRequest.getUsername() != null ? loginRequest.getUsername().trim() : "";
        String cleanPassword = loginRequest.getPassword() != null ? loginRequest.getPassword().trim() : "";

        Authentication authentication = authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(cleanUsername, cleanPassword)
        );

        SecurityContextHolder.getContext().setAuthentication(authentication);
        String jwt = tokenProvider.generateToken(authentication);

        User user = resolveUserByIdentifier(cleanUsername).orElseThrow();
        RefreshToken refreshToken = refreshTokenService.createRefreshToken(user.getUsername());

        auditService.logAction(user.getUsername(), "USER_LOGIN", "User", user.getId(), "User logged in successfully");

        AuthResponse authResponse = new AuthResponse(
                jwt,
                refreshToken.getToken(),
                user.getUsername(),
                user.getFullName(),
                user.getRole(),
                user.getDepartment(),
                user.getMobile(),
                user.isEmailVerified()
        );
        authResponse.setEmail(resolveUserEmail(user));
        authResponse.setSection(user.getSection());
        return ResponseEntity.ok(authResponse);
    }

    private Optional<User> resolveUserByIdentifier(String identifier) {
        String clean = identifier != null ? identifier.trim() : "";
        if (clean.isEmpty()) return Optional.empty();
        return userRepository.findByUsernameIgnoreCase(clean)
                .or(() -> userRepository.findFirstByEmailIgnoreCase(clean));
    }

    private String resolveUserEmail(User user) {
        return user.resolveContactEmail();
    }

    private String resolveOtpRecipient(User user) {
        String email = resolveUserEmail(user);
        return !email.isBlank() ? email : user.getUsername();
    }

    @PostMapping("/refreshtoken")
    public ResponseEntity<?> refreshToken(@RequestBody Map<String, String> request) {
        String requestRefreshToken = request.get("refreshToken");

        Optional<RefreshToken> tokenOpt = refreshTokenService.findByToken(requestRefreshToken);
        if (tokenOpt.isPresent()) {
            RefreshToken token = refreshTokenService.verifyExpiration(tokenOpt.get());
            User user = token.getUser();
            UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(
                    user.getUsername(), null, java.util.Collections.emptyList());
            String jwt = tokenProvider.generateToken(auth);
            return ResponseEntity.ok(new AuthResponse(jwt, requestRefreshToken, user.getUsername(),
                    user.getFullName(), user.getRole(), user.getDepartment(), user.getMobile(), user.isEmailVerified()));
        }

        return ResponseEntity.badRequest().body(new ApiResponse(false, "Refresh token is invalid or expired!"));
    }

    @PostMapping("/logout")
    public ResponseEntity<ApiResponse> logoutUser(@RequestBody Map<String, String> request) {
        String username = request.get("username");
        if (username != null) {
            refreshTokenService.deleteByUsername(username);
            auditService.logAction(username, "USER_LOGOUT", "User", null, "User logged out successfully");
        }
        return ResponseEntity.ok(new ApiResponse(true, "User logged out successfully!"));
    }

    @PostMapping("/register")
    public ResponseEntity<ApiResponse> register(@RequestBody User user) {
        String cleanUsername = user.getUsername() != null ? user.getUsername().trim() : "";
        if (cleanUsername.isEmpty()) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "Academic ID / Email is required!"));
        }
        user.setUsername(cleanUsername);
        if (userRepository.existsByUsername(cleanUsername) || userRepository.findByUsernameIgnoreCase(cleanUsername).isPresent()) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "Username is already taken!"));
        }
        if (user.getEmail() != null && !user.getEmail().isBlank()) {
            String cleanEmail = user.getEmail().trim();
            user.setEmail(cleanEmail);
            if (resolveUserByIdentifier(cleanEmail).isPresent()) {
                return ResponseEntity.badRequest().body(new ApiResponse(false, "Email address is already registered!"));
            }
        }

        String canonicalRole = User.normalizeRole(user.getRole());
        if ("HOD".equals(canonicalRole)) {
            return ResponseEntity.status(403).body(new ApiResponse(false,
                    "Admin / HOD accounts cannot be self-registered. Please ask your Primary Admin to provision your Admin account."));
        }
        user.setRole(canonicalRole);
        user.setSection(User.sanitizeSectionForRole(canonicalRole, user.getSection()));
        if ((user.getEmail() == null || user.getEmail().isBlank()) && cleanUsername.contains("@")) {
            user.setEmail(cleanUsername);
        }
        if (user.getPassword() != null && passwordEncoder != null && !user.getPassword().startsWith("$2a$")) {
            user.setPassword(passwordEncoder.encode(user.getPassword().trim()));
        }
        if (user.getImageUrl() == null || user.getImageUrl().isEmpty()) {
            user.setImageUrl("https://ui-avatars.com/api/?name=" + user.getFullName());
        }

        // Generate 6-digit OTP for Email Verification
        String code = String.format("%06d", new Random().nextInt(900000) + 100000);
        user.setEmailVerified(false);
        user.setVerificationCode(code);
        user.setVerificationCodeExpiry(LocalDateTime.now().plusMinutes(15));

        User saved = userRepository.save(user);
        auditService.logAction("ADMIN", "REGISTER_USER", "User", saved.getId(), "Registered new user: " + saved.getUsername() + " (" + saved.getRole() + ")");

        // Dispatch verification email (fast HTTPS/SMTP with Render Free Tier fallback)
        String otpTarget = resolveOtpRecipient(saved);
        boolean sent = emailService.sendVerificationCodeSync(otpTarget, code);
        if (sent) {
            return ResponseEntity.ok(new ApiResponse(true, "Account created! 6-digit verification OTP sent to " + otpTarget + ".", Map.of("emailSent", true)));
        }
        return ResponseEntity.ok(new ApiResponse(true,
                "Account created! Outbound SMTP is restricted on free cloud hosting — use In-App OTP: " + code,
                Map.of("emailSent", false, "fallbackOtp", code)));
    }

    @PostMapping("/verify-email")
    public ResponseEntity<ApiResponse> verifyEmail(@Valid @RequestBody VerifyEmailRequest request) {
        String cleanUser = request.getUsername() != null ? request.getUsername().trim() : "";
        Optional<User> userOpt = resolveUserByIdentifier(cleanUser);
        if (userOpt.isEmpty()) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "User not found!"));
        }

        User user = userOpt.get();
        if (user.isEmailVerified()) {
            return ResponseEntity.ok(new ApiResponse(true, "Email is already verified."));
        }

        if (user.getVerificationCode() == null || !user.getVerificationCode().equals(request.getCode())) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "Invalid verification code!"));
        }

        if (user.getVerificationCodeExpiry() != null && user.getVerificationCodeExpiry().isBefore(LocalDateTime.now())) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "Verification code has expired! Please request a new code."));
        }

        user.setEmailVerified(true);
        user.setVerificationCode(null);
        user.setVerificationCodeExpiry(null);
        userRepository.save(user);

        auditService.logAction(user.getUsername(), "VERIFY_EMAIL", "User", user.getId(), "Email verified successfully");

        return ResponseEntity.ok(new ApiResponse(true, "Email verified successfully!"));
    }

    @PostMapping("/resend-code")
    public ResponseEntity<ApiResponse> resendVerificationCode(@RequestBody Map<String, String> request) {
        String username = request.get("username");
        if (username == null || username.trim().isEmpty()) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "Username is required!"));
        }

        String cleanUser = username.trim();
        Optional<User> userOpt = resolveUserByIdentifier(cleanUser);
        if (userOpt.isEmpty()) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "User not found!"));
        }

        User user = userOpt.get();
        if (user.isEmailVerified()) {
            return ResponseEntity.ok(new ApiResponse(true, "Email is already verified."));
        }

        String code = String.format("%06d", new Random().nextInt(900000) + 100000);
        user.setVerificationCode(code);
        user.setVerificationCodeExpiry(LocalDateTime.now().plusMinutes(15));
        userRepository.save(user);

        boolean sent = emailService.sendVerificationCodeSync(resolveOtpRecipient(user), code);
        auditService.logAction(user.getUsername(), "RESEND_VERIFICATION_CODE", "User", user.getId(), "Resent email verification OTP");

        if (sent) {
            return ResponseEntity.ok(new ApiResponse(true, "A new 6-digit verification OTP code has been sent to your email.", Map.of("emailSent", true)));
        }
        return ResponseEntity.ok(new ApiResponse(true,
                "Cloud SMTP port 587 is blocked on Render Free Tier — use In-App OTP: " + code,
                Map.of("emailSent", false, "fallbackOtp", code)));
    }

    @PostMapping("/change-password")
    public ResponseEntity<ApiResponse> changePassword(@RequestBody Map<String, String> data) {
        String username = data.get("username");
        String oldPassword = data.get("oldPassword");
        String newPassword = data.get("newPassword");

        Optional<User> found = resolveUserByIdentifier(username);
        if (found.isPresent()) {
            User u = found.get();
            boolean matches = passwordEncoder != null
                    ? (passwordEncoder.matches(oldPassword, u.getPassword()) || u.getPassword().equals(oldPassword))
                    : u.getPassword().equals(oldPassword);
            if (matches) {
                u.setPassword(passwordEncoder != null ? passwordEncoder.encode(newPassword) : newPassword);
                userRepository.save(u);
                auditService.logAction(u.getUsername(), "CHANGE_PASSWORD", "User", u.getId(), "Updated password successfully");
                return ResponseEntity.ok(new ApiResponse(true, "Password updated successfully!"));
            }
        }
        return ResponseEntity.badRequest().body(new ApiResponse(false, "Incorrect current password!"));
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<ApiResponse> forgotPassword(@RequestBody Map<String, String> request) {
        String username = request.get("username") != null ? request.get("username").trim() : "";
        if (username.isEmpty()) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "Email / username is required!"));
        }

        Optional<User> userOpt = resolveUserByIdentifier(username);
        if (userOpt.isEmpty()) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "No account found for '" + username + "'."));
        }

        User user = userOpt.get();
        String code = String.format("%06d", new Random().nextInt(900000) + 100000);
        user.setVerificationCode(code);
        user.setVerificationCodeExpiry(LocalDateTime.now().plusMinutes(15));
        userRepository.save(user);

        boolean sent = emailService.sendPasswordResetOtpSync(resolveOtpRecipient(user), code);
        auditService.logAction(user.getUsername(), "FORGOT_PASSWORD_OTP", "User", user.getId(), "Dispatched password reset OTP to email");

        if (sent) {
            return ResponseEntity.ok(new ApiResponse(true, "6-digit Password Reset OTP has been sent to your email!", Map.of("emailSent", true)));
        }
        return ResponseEntity.ok(new ApiResponse(true,
                "Cloud SMTP port 587 is blocked on Render Free Tier — use In-App Reset OTP: " + code,
                Map.of("emailSent", false, "fallbackOtp", code)));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<ApiResponse> resetPassword(@RequestBody Map<String, String> request) {
        String username = request.get("username") != null ? request.get("username").trim() : "";
        String code = request.get("code") != null ? request.get("code").trim() : "";
        String newPassword = request.get("newPassword") != null ? request.get("newPassword").trim() : "";

        if (username.isEmpty() || code.isEmpty() || newPassword.isEmpty()) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "Username, OTP code, and new password are required!"));
        }

        Optional<User> userOpt = resolveUserByIdentifier(username);
        if (userOpt.isEmpty()) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "User not found!"));
        }

        User user = userOpt.get();
        if (user.getVerificationCode() == null || !user.getVerificationCode().equals(code)) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "Invalid password reset OTP code!"));
        }

        if (user.getVerificationCodeExpiry() != null && user.getVerificationCodeExpiry().isBefore(LocalDateTime.now())) {
            return ResponseEntity.badRequest().body(new ApiResponse(false, "OTP code has expired! Please request a new one."));
        }

        user.setPassword(passwordEncoder != null ? passwordEncoder.encode(newPassword) : newPassword);
        user.setEmailVerified(true);
        user.setVerificationCode(null);
        user.setVerificationCodeExpiry(null);
        userRepository.save(user);

        auditService.logAction(user.getUsername(), "RESET_PASSWORD", "User", user.getId(), "Password reset successfully via Email OTP");
        return ResponseEntity.ok(new ApiResponse(true, "Password reset successful! You can now sign in with your new password."));
    }

    @GetMapping("/profile")
    public ResponseEntity<?> getMyProfile(Principal principal) {
        if (principal == null) {
            return ResponseEntity.status(401).body(new ApiResponse(false, "Authentication required."));
        }
        User user = userRepository.findByUsernameIgnoreCase(principal.getName()).orElseThrow();
        return ResponseEntity.ok(toProfileMap(user));
    }

    @PutMapping("/profile")
    public ResponseEntity<ApiResponse> updateMyProfile(@RequestBody Map<String, String> body, Principal principal) {
        if (principal == null) {
            return ResponseEntity.status(401).body(new ApiResponse(false, "Authentication required."));
        }
        User user = userRepository.findByUsernameIgnoreCase(principal.getName()).orElseThrow();
        if (body.get("fullName") != null && !body.get("fullName").trim().isEmpty()) {
            user.setFullName(body.get("fullName").trim());
        }
        if (body.containsKey("mobile")) {
            user.setMobile(body.get("mobile") != null ? body.get("mobile").trim() : "");
        }
        if (body.containsKey("email")) {
            String newEmail = body.get("email") != null ? body.get("email").trim() : "";
            if (!newEmail.isEmpty()) {
                Optional<User> existingOwner = resolveUserByIdentifier(newEmail);
                if (existingOwner.isPresent() && !existingOwner.get().getUsername().equalsIgnoreCase(user.getUsername())) {
                    return ResponseEntity.badRequest().body(new ApiResponse(false, "That email address is already linked to another account."));
                }
            }
            user.setEmail(newEmail);
        }
        if (body.containsKey("department") && body.get("department") != null && !body.get("department").trim().isEmpty()) {
            user.setDepartment(body.get("department").trim());
        }
        if (body.containsKey("section")) {
            user.setSection(User.sanitizeSectionForRole(user.getRole(), body.get("section")));
        }
        if (body.containsKey("imageUrl") && body.get("imageUrl") != null && !body.get("imageUrl").trim().isEmpty()) {
            user.setImageUrl(body.get("imageUrl").trim());
        }

        User saved = userRepository.save(user);
        auditService.logAction(saved.getUsername(), "UPDATE_PROFILE", "User", saved.getId(),
                "Updated profile (" + saved.getRole() + "): " + saved.getFullName());

        return ResponseEntity.ok(new ApiResponse(true, "Profile updated successfully!", toProfileMap(saved)));
    }

    private Map<String, Object> toProfileMap(User u) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("username", u.getUsername());
        m.put("fullName", u.getFullName());
        m.put("role", u.getRole());
        m.put("department", u.getDepartment() != null ? u.getDepartment() : "Computer Science");
        m.put("mobile", u.getMobile() != null ? u.getMobile() : "");
        m.put("email", resolveUserEmail(u));
        m.put("section", u.getSection() != null ? u.getSection() : "");
        m.put("emailVerified", u.isEmailVerified());
        m.put("imageUrl", u.getImageUrl() != null ? u.getImageUrl() : "");
        return m;
    }

    @GetMapping("/faculty")
    public ResponseEntity<java.util.List<Map<String, Object>>> getFacultyDirectory() {
        java.util.List<User> profs = userRepository.findByRole("PROFESSOR");
        java.util.List<Map<String, Object>> directory = new java.util.ArrayList<>();
        for (User u : profs) {
            Map<String, Object> entry = new java.util.LinkedHashMap<>();
            entry.put("id", u.getId());
            entry.put("username", u.getUsername());
            entry.put("fullName", u.getFullName());
            entry.put("department", u.getDepartment());
            entry.put("role", u.getRole());
            directory.add(entry);
        }
        return ResponseEntity.ok(directory);
    }
}
