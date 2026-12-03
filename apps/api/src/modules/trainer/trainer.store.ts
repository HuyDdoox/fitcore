export interface OfflineTrainerSchedule {
  workStartHour: number;
  workEndHour: number;
  offDays: number[];
}

export interface OfflineWorkoutPlanRecord {
  id: string;
  memberId: string;
  trainerId: string;
  trainerName: string;
  title: string;
  goal: string | null;
  schedule: string;
  exercises: string;
  notes: string | null;
  createdAt: Date;
}

export const offlineTrainerScheduleStore = new Map<string, OfflineTrainerSchedule>();
export const workoutPlanStore: OfflineWorkoutPlanRecord[] = [];
