package com.smartscheduler.service;

import com.smartscheduler.entity.Notification;
import com.smartscheduler.repository.NotificationRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.Arrays;
import java.util.List;
import java.util.Map;

@Service
public class NotificationService {

    @Autowired
    private NotificationRepository notificationRepository;

    @Autowired(required = false)
    private RealtimeEventService realtimeEventService;

    public void sendNotification(String recipient, String title, String message, String type) {
        Notification notification = new Notification(recipient, title, message, type);
        Notification saved = notificationRepository.save(notification);
        if (realtimeEventService != null) {
            realtimeEventService.broadcast("NOTIFICATION", Map.of(
                    "id", saved.getId() != null ? saved.getId() : 0L,
                    "recipient", recipient,
                    "title", title,
                    "message", message,
                    "type", type
            ));
        }
    }

    public List<Notification> getNotificationsForUser(String username) {
        return notificationRepository.findByRecipientUsernameInOrderByCreatedAtDesc(Arrays.asList(username, "ALL"));
    }

    public void markAsRead(Long id) {
        notificationRepository.findById(id).ifPresent(n -> {
            n.setIsRead(true);
            notificationRepository.save(n);
        });
    }

    public int markAllAsRead(String username) {
        List<Notification> list = getNotificationsForUser(username);
        int updated = 0;
        for (Notification n : list) {
            if (!Boolean.TRUE.equals(n.getIsRead())) {
                n.setIsRead(true);
                updated++;
            }
        }
        if (updated > 0) {
            notificationRepository.saveAll(list);
        }
        return updated;
    }
}
