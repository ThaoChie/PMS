package com.pms.backend.service;

import com.pms.backend.dao.WorkflowStatusRepository;
import com.pms.backend.dao.WorkflowTransitionRepository;
import com.pms.backend.model.Project;
import com.pms.backend.model.WorkflowStatus;
import com.pms.backend.model.WorkflowTransition;
import com.pms.backend.service.impl.DefaultWorkflowSeederImpl;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class DefaultWorkflowSeederImplTest {

    @Test
    void seedDefaultWorkflow_HandlesNullExistingAndNewProject() {
        WorkflowStatusRepository statusRepo = mock(WorkflowStatusRepository.class);
        WorkflowTransitionRepository transRepo = mock(WorkflowTransitionRepository.class);
        DefaultWorkflowSeederImpl seeder = new DefaultWorkflowSeederImpl(statusRepo, transRepo);

        seeder.seedDefaultWorkflow(null);
        seeder.seedDefaultWorkflow(new Project());
        verifyNoInteractions(statusRepo, transRepo);

        Project p = new Project();
        p.setId(1L);
        when(statusRepo.findByProjectIdOrderByPositionAsc(1L)).thenReturn(List.of(new WorkflowStatus()));
        seeder.seedDefaultWorkflow(p);
        verify(statusRepo, never()).save(any());

        when(statusRepo.findByProjectIdOrderByPositionAsc(1L)).thenReturn(List.of());
        when(statusRepo.save(any(WorkflowStatus.class))).thenAnswer(inv -> inv.getArgument(0));
        seeder.seedDefaultWorkflow(p);
        verify(statusRepo, times(4)).save(any(WorkflowStatus.class));
        verify(transRepo, times(5)).save(any(WorkflowTransition.class));
    }
}
