export interface TaskAutoAssignmentConfig {
  enableAutoAssignment: boolean;
  assignmentStrategy:
    | 'Nearest Operator'
    | 'Broadcast Mode'
    | 'Capacity Balancing'
    | 'Skill-based Assignment';
  maxTaskPerOperator: number;
  reassignmentTimeoutMinutes: number;
  considerOperatorEquipmentType: boolean;
}

export interface CascadingMoveConfig {
  enableCascadingMoves: boolean;
  maxContainersAbove: number;
  rehandleStrategy: string;
  temporarySlotStrategy: string;
  escalationRules: string;
}

export const DEFAULT_TASK_AUTO_ASSIGNMENT_CONFIG: TaskAutoAssignmentConfig = {
  enableAutoAssignment: true,
  assignmentStrategy: 'Nearest Operator',
  maxTaskPerOperator: 3,
  reassignmentTimeoutMinutes: 10,
  considerOperatorEquipmentType: true,
};

export const DEFAULT_CASCADING_MOVE_CONFIG: CascadingMoveConfig = {
  enableCascadingMoves: true,
  maxContainersAbove: 3,
  rehandleStrategy: 'Move to nearest available slot',
  temporarySlotStrategy: 'Use same block if available',
  escalationRules: 'Stop and alert supervisor',
};
