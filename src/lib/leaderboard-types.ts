export interface LeaderboardRules {
  points_per_mark: number;
  points_per_task: number;
  high_score_bonus: number;
  points_per_present: number;
  points_per_late: number;
}

export const DEFAULT_LEADERBOARD_RULES: LeaderboardRules = {
  points_per_mark: 1,
  points_per_task: 15,
  high_score_bonus: 10,
  points_per_present: 10,
  points_per_late: 5,
};

export interface LeaderboardEntry {
  student_key: string;
  student_name: string;
  candidate_number?: string | null;
  cohort_name?: string | null;
  avatar_url?: string | null;
  total_points: number;
  exam_points: number;
  attendance_points: number;
  graded_tasks: number;
  average_pct: number;
  present_count: number;
  late_count: number;
}
