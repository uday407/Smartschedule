package com.smartscheduler.entity;

import jakarta.persistence.*;

@Entity
@Table(name = "campus_config")
public class CampusConfig {

    @Id
    private Long id = 1L;

    @Column(length = 2000, nullable = false)
    private String departmentsCsv = "Computer Science,Artificial Intelligence,Information Technology,Data Science";

    @Column(length = 2000, nullable = false)
    private String groupsCsv = "Group A,Group B,Group C";

    public CampusConfig() {}

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getDepartmentsCsv() { return departmentsCsv; }
    public void setDepartmentsCsv(String departmentsCsv) { this.departmentsCsv = departmentsCsv; }

    public String getGroupsCsv() { return groupsCsv; }
    public void setGroupsCsv(String groupsCsv) { this.groupsCsv = groupsCsv; }
}
