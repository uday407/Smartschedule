package com.smartscheduler.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

@Service
public class RealtimeEventService {

    private static final Logger log = LoggerFactory.getLogger(RealtimeEventService.class);
    private final List<SseEmitter> emitters = new CopyOnWriteArrayList<>();

    public SseEmitter subscribe() {
        SseEmitter emitter = new SseEmitter(0L); // No timeout; kept alive by heartbeats
        emitters.add(emitter);

        emitter.onCompletion(() -> emitters.remove(emitter));
        emitter.onTimeout(() -> emitters.remove(emitter));
        emitter.onError(e -> emitters.remove(emitter));

        try {
            emitter.send(SseEmitter.event()
                    .name("CONNECTED")
                    .data(Map.of(
                            "type", "CONNECTED",
                            "timestamp", Instant.now().toString(),
                            "activeClients", emitters.size()
                    )));
        } catch (IOException e) {
            emitters.remove(emitter);
        }
        return emitter;
    }

    public void broadcast(String eventType, Map<String, Object> payload) {
        if (emitters.isEmpty()) return;

        Map<String, Object> envelope = new java.util.HashMap<>(payload != null ? payload : Map.of());
        envelope.put("eventType", eventType);
        envelope.put("timestamp", Instant.now().toString());

        for (SseEmitter emitter : emitters) {
            try {
                emitter.send(SseEmitter.event()
                        .name(eventType)
                        .data(envelope));
            } catch (Exception e) {
                log.debug("Removing stale SSE client: {}", e.getMessage());
                emitters.remove(emitter);
            }
        }
    }

    public int getActiveClientCount() {
        return emitters.size();
    }
}
