package com.smartscheduler.controller;

import com.smartscheduler.service.RealtimeEventService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.Map;

@RestController
@RequestMapping("/api/events")
public class RealtimeController {

    @Autowired
    private RealtimeEventService realtimeEventService;

    @GetMapping(value = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter streamEvents() {
        return realtimeEventService.subscribe();
    }

    @GetMapping("/status")
    public ResponseEntity<Map<String, Object>> streamStatus() {
        return ResponseEntity.ok(Map.of(
                "live", true,
                "activeClients", realtimeEventService.getActiveClientCount()
        ));
    }
}
