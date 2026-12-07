package com.smartscheduler.config;

import com.smartscheduler.security.CustomUserDetailsService;
import com.smartscheduler.security.JwtAuthenticationFilter;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.List;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

    @Autowired
    private CustomUserDetailsService userDetailsService;

    @Bean
    public JwtAuthenticationFilter jwtAuthenticationFilter() {
        return new JwtAuthenticationFilter();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public DaoAuthenticationProvider authenticationProvider() {
        DaoAuthenticationProvider authProvider = new DaoAuthenticationProvider();
        authProvider.setUserDetailsService(userDetailsService);
        authProvider.setPasswordEncoder(passwordEncoder());
        return authProvider;
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration authConfig) throws Exception {
        return authConfig.getAuthenticationManager();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOriginPatterns(List.of(
                "https://smartschedule-eight.vercel.app",
                "https://*.vercel.app",
                "https://*.onrender.com",
                "http://localhost:*",
                "http://127.0.0.1:*"
        ));
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("*"));
        configuration.setExposedHeaders(List.of("Authorization", "Content-Type", "X-Requested-With", "Accept"));
        configuration.setAllowCredentials(true);
        configuration.setMaxAge(3600L);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http
            .cors(cors -> cors.configurationSource(corsConfigurationSource()))
            .csrf(csrf -> csrf.disable())
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                .requestMatchers("/api/auth/profile").authenticated()
                .requestMatchers(
                    "/",
                    "/welcome",
                    "/api/auth/**",
                    "/api/health",
                    "/api/heartbeat",
                    "/api/hashtable",
                    "/api/events/**",
                    "/v3/api-docs/**",
                    "/swagger-ui/**",
                    "/swagger-ui.html",
                    "/actuator/health",
                    "/actuator/info"
                ).permitAll()
                .requestMatchers(HttpMethod.GET, "/api/campus-config").permitAll()
                // Strict RBAC for HOD / Admin operations
                .requestMatchers(HttpMethod.PUT, "/api/campus-config").hasRole("HOD")
                .requestMatchers("/api/admin/**").hasRole("HOD")
                .requestMatchers("/api/audit-logs", "/api/backup/**").hasRole("HOD")
                .requestMatchers("/api/ai/generate-timetable").hasRole("HOD")
                .requestMatchers(HttpMethod.PUT, "/api/schedules/*/approval").hasRole("HOD")
                .requestMatchers(HttpMethod.PUT, "/api/schedules/*").hasRole("HOD")
                .requestMatchers(HttpMethod.DELETE, "/api/schedules/*").hasRole("HOD")
                .requestMatchers(HttpMethod.POST, "/api/rooms/**").hasRole("HOD")
                .requestMatchers(HttpMethod.PUT, "/api/rooms/**").hasRole("HOD")
                .requestMatchers(HttpMethod.PATCH, "/api/rooms/**").hasRole("HOD")
                .requestMatchers(HttpMethod.DELETE, "/api/rooms/**").hasRole("HOD")
                .requestMatchers("/api/email/**", "/api/test-email").hasRole("HOD")
                // Only HOD & PROFESSOR can create/check schedules & substitute suggestions
                .requestMatchers("/api/ai/suggest-substitute").hasAnyRole("HOD", "PROFESSOR")
                .requestMatchers(HttpMethod.POST, "/api/schedules", "/api/schedules/check-conflicts").hasAnyRole("HOD", "PROFESSOR")
                .anyRequest().authenticated()
            );

        http.authenticationProvider(authenticationProvider());
        http.addFilterBefore(jwtAuthenticationFilter(), UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }
}
