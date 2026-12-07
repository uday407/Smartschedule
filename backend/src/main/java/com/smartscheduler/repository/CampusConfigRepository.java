package com.smartscheduler.repository;

import com.smartscheduler.entity.CampusConfig;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface CampusConfigRepository extends JpaRepository<CampusConfig, Long> {
}
