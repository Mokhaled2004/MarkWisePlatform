import { pgTable, varchar, integer, timestamp, boolean, text, json } from "drizzle-orm/pg-core";

/**
 * Exact schema of the existing 'users' table in Neon PostgreSQL.
 * Fully interoperable between Next.js Platform (Drizzle ORM) and FastAPI Backend (SQLAlchemy).
 */
export const users = pgTable("users", {
  id: varchar("id", { length: 100 }).primaryKey(),
  email: varchar("email", { length: 255 }).unique(), // Optional for parent accounts (who sign up via phone_number)
  full_name: varchar("full_name", { length: 150 }).notNull(),
  hashed_password: varchar("hashed_password", { length: 255 }),
  auth_provider: varchar("auth_provider", { length: 30 }).default("email").notNull(),
  avatar_url: varchar("avatar_url", { length: 500 }),
  role: varchar("role", { length: 20 }).default("student").notNull(), // 'teacher', 'student', 'parent', 'admin'
  teacher_code: varchar("teacher_code", { length: 50 }),
  class_name: varchar("class_name", { length: 150 }),
  phone_number: varchar("phone_number", { length: 50 }),
  candidate_number: varchar("candidate_number", { length: 50 }),
  school_id: varchar("school_id", { length: 100 }),
  credits: integer("credits").default(250).notNull(),
  last_credit_reset: timestamp("last_credit_reset").defaultNow().notNull(),
  stamp_config: json("stamp_config"),
  created_at: timestamp("created_at").defaultNow().notNull(),
  updated_at: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * Teacher Cohorts (Classes / Student Groups) in Neon PostgreSQL
 */
export const teacherCohorts = pgTable("teacher_cohorts", {
  id: varchar("id", { length: 100 }).primaryKey(),
  teacher_id: varchar("teacher_id", { length: 100 }).notNull(),
  name: varchar("name", { length: 150 }).notNull(),
  session_term: varchar("session_term", { length: 100 }).notNull(),
  subject_code: varchar("subject_code", { length: 100 }).default("WST01").notNull(),
  unit_codes: json("unit_codes").$type<string[]>().default([]).notNull(),
  grading_scale: varchar("grading_scale", { length: 20 }).default("A*-G").notNull(),
  class_code: varchar("class_code", { length: 50 }).notNull().unique(),
  is_active: boolean("is_active").default(true).notNull(),
  created_at: timestamp("created_at").defaultNow().notNull(),
});

/**
 * Curriculum Units (e.g. WST01 S1, WMA13 P3 under YMA01 IAL Mathematics; P2/P4/P6 under Chemistry)
 */
export const curriculumUnits = pgTable("curriculum_units", {
  id: varchar("id", { length: 100 }).primaryKey(),
  subject_code: varchar("subject_code", { length: 100 }).notNull(),
  unit_code: varchar("unit_code", { length: 100 }).notNull(),
  short_label: varchar("short_label", { length: 50 }).notNull(),
  name: varchar("name", { length: 200 }).notNull(),
  total_marks: integer("total_marks").default(75).notNull(),
  duration_minutes: integer("duration_minutes").default(90).notNull(),
  sort_order: integer("sort_order").default(0).notNull(),
  created_at: timestamp("created_at").defaultNow().notNull(),
});

/**
 * Links between teachers, cohorts, and students in Neon PostgreSQL
 */
export const teacherStudentLinks = pgTable("teacher_student_links", {
  id: varchar("id", { length: 100 }).primaryKey(),
  cohort_id: varchar("cohort_id", { length: 100 }),
  teacher_id: varchar("teacher_id", { length: 100 }).notNull(),
  student_id: varchar("student_id", { length: 100 }).notNull(),
  class_label: varchar("class_label", { length: 150 }).default("General Cohort").notNull(),
  joined_at: timestamp("joined_at").defaultNow().notNull(),
});

/**
 * Teacher Assignments in Neon PostgreSQL
 */
export const assignments = pgTable("assignments", {
  id: varchar("id", { length: 100 }).primaryKey(),
  access_code: varchar("access_code", { length: 30 }).notNull().unique(),
  teacher_id: varchar("teacher_id", { length: 100 }).notNull(),
  cohort_id: varchar("cohort_id", { length: 100 }).notNull(),
  title: varchar("title", { length: 150 }).notNull(),
  description: text("description"),
  subject_code: varchar("subject_code", { length: 100 }).notNull(),
  paper_id: varchar("paper_id", { length: 100 }),
  question_map: json("question_map"),
  resources: json("resources").default([]).notNull(),
  type: varchar("type", { length: 50 }).default("classified").notNull(), // 'exam' | 'quiz' | 'classified' | 'pastpaper'
  duration_minutes: integer("duration_minutes"),
  is_online: boolean("is_online").default(true).notNull(),
  total_marks: integer("total_marks").default(75).notNull(),
  deadline: timestamp("deadline", { withTimezone: true }).notNull(),
  allow_late: boolean("allow_late").default(true).notNull(),
  is_active: boolean("is_active").default(true).notNull(),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Student Submissions (linked to Exam Papers & Assignments for AI auto-correction)
 */
export const studentSubmissions = pgTable("student_submissions", {
  id: varchar("id", { length: 100 }).primaryKey(),
  paper_id: varchar("paper_id", { length: 100 }),
  assignment_id: varchar("assignment_id", { length: 100 }),
  user_id: varchar("user_id", { length: 100 }),
  student_name: varchar("student_name", { length: 100 }).notNull(),
  candidate_number: varchar("candidate_number", { length: 50 }),
  total_marks_awarded: integer("total_marks_awarded").default(0).notNull(),
  total_marks_available: integer("total_marks_available").default(75).notNull(),
  percentage: varchar("percentage", { length: 20 }).default("0%").notNull(),
  grade: varchar("grade", { length: 10 }).default("U").notNull(),
  report_data: json("report_data").default({}).notNull(),
  teacher_feedback: text("teacher_feedback"),
  teacher_score_override: integer("teacher_score_override"),
  file_path: varchar("file_path", { length: 500 }),
  submission_status: varchar("submission_status", { length: 30 }).default("PENDING_GRADING").notNull(),
  is_late: boolean("is_late").default(false).notNull(),
  created_at: timestamp("created_at").defaultNow().notNull(),
});

export type UserSelect = typeof users.$inferSelect;
export type UserInsert = typeof users.$inferInsert;

export type TeacherCohortSelect = typeof teacherCohorts.$inferSelect;
export type TeacherCohortInsert = typeof teacherCohorts.$inferInsert;

export type TeacherStudentLinkSelect = typeof teacherStudentLinks.$inferSelect;
export type TeacherStudentLinkInsert = typeof teacherStudentLinks.$inferInsert;

export type AssignmentSelect = typeof assignments.$inferSelect;
export type AssignmentInsert = typeof assignments.$inferInsert;

export type StudentSubmissionSelect = typeof studentSubmissions.$inferSelect;
export type StudentSubmissionInsert = typeof studentSubmissions.$inferInsert;

/**
 * User Notifications in Neon PostgreSQL
 */
export const notifications = pgTable("notifications", {
  id: varchar("id", { length: 100 }).primaryKey(),
  user_id: varchar("user_id", { length: 100 }).notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  message: text("message").notNull(),
  type: varchar("type", { length: 30 }).default("info").notNull(), // 'info', 'success', 'warning', 'reminder', 'submission'
  link: varchar("link", { length: 500 }),
  is_read: boolean("is_read").default(false).notNull(),
  created_at: timestamp("created_at").defaultNow().notNull(),
});

export type NotificationSelect = typeof notifications.$inferSelect;
export type NotificationInsert = typeof notifications.$inferInsert;

/**
 * Web Push Subscriptions in Neon PostgreSQL (session-scoped per logged-in browser/device)
 */
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: varchar("id", { length: 100 }).primaryKey(),
  user_id: varchar("user_id", { length: 100 }).notNull(),
  endpoint: text("endpoint").notNull(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  expires_at: timestamp("expires_at"),
  created_at: timestamp("created_at").defaultNow().notNull(),
  updated_at: timestamp("updated_at").defaultNow().notNull(),
});

export type PushSubscriptionSelect = typeof pushSubscriptions.$inferSelect;
export type PushSubscriptionInsert = typeof pushSubscriptions.$inferInsert;

/**
 * Subscription Plans Catalog in Neon PostgreSQL
 */
export const plans = pgTable("plans", {
  id: varchar("id", { length: 50 }).primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  price_label: varchar("price_label", { length: 50 }).notNull(),
  price_usd: integer("price_usd").default(0).notNull(),
  papers_limit: integer("papers_limit").notNull(),
  billing_cycle: varchar("billing_cycle", { length: 30 }).default("monthly").notNull(),
  features: json("features").default([]).notNull(),
  description: text("description"),
  is_active: boolean("is_active").default(true).notNull(),
  sort_order: integer("sort_order").default(0).notNull(),
  created_at: timestamp("created_at").defaultNow().notNull(),
});

/**
 * Per-User Active Subscription & Usage in Neon PostgreSQL
 */
export const subscriptions = pgTable("subscriptions", {
  id: varchar("id", { length: 100 }).primaryKey(),
  user_id: varchar("user_id", { length: 100 }).notNull().unique(),
  plan_id: varchar("plan_id", { length: 50 }).notNull(),
  status: varchar("status", { length: 30 }).default("active").notNull(),
  papers_limit: integer("papers_limit").default(3).notNull(),
  papers_used: integer("papers_used").default(0).notNull(),
  period_start: timestamp("period_start").defaultNow().notNull(),
  period_end: timestamp("period_end"),
  created_at: timestamp("created_at").defaultNow().notNull(),
  updated_at: timestamp("updated_at").defaultNow().notNull(),
});

export type PlanSelect = typeof plans.$inferSelect;
export type SubscriptionSelect = typeof subscriptions.$inferSelect;

/**
 * Persistent Mistake Bank Resolutions in Neon PostgreSQL
 */
export const mistakeResolutions = pgTable("mistake_resolutions", {
  mistake_id: varchar("mistake_id", { length: 150 }).primaryKey(),
  user_id: varchar("user_id", { length: 100 }),
  status: varchar("status", { length: 30 }).default("CONQUERED").notNull(),
  updated_at: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * Teacher Custom Chapter Distributions mapped to Official Syllabus Parent Units
 */
export const teacherCustomChapters = pgTable("teacher_custom_chapters", {
  id: varchar("id", { length: 100 }).primaryKey(),
  teacher_id: varchar("teacher_id", { length: 100 }).notNull(),
  subject_code: varchar("subject_code", { length: 50 }).notNull(),
  chapter_number: varchar("chapter_number", { length: 50 }).notNull(),
  chapter_title: varchar("chapter_title", { length: 255 }).notNull(),
  parent_unit_id: varchar("parent_unit_id", { length: 100 }).notNull(),
  parent_unit_number: varchar("parent_unit_number", { length: 50 }).notNull(),
  parent_unit_title: varchar("parent_unit_title", { length: 255 }).notNull(),
  selected_topics: json("selected_topics").default([]).notNull(),
  resources: json("resources").default([]).notNull(),
  notes: text("notes"),
  order_index: integer("order_index").default(0).notNull(),
  created_at: timestamp("created_at").defaultNow().notNull(),
});

/**
 * Scheduled Online Meetings & Recorded Sessions linked to Teacher Chapters
 */
export const classSessions = pgTable("class_sessions", {
  id: varchar("id", { length: 100 }).primaryKey(),
  teacher_id: varchar("teacher_id", { length: 100 }).notNull(),
  cohort_id: varchar("cohort_id", { length: 100 }),
  subject_code: varchar("subject_code", { length: 50 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  chapter_id: varchar("chapter_id", { length: 100 }),
  chapter_label: varchar("chapter_label", { length: 255 }),
  scheduled_date: varchar("scheduled_date", { length: 20 }).notNull(), // YYYY-MM-DD
  start_time: varchar("start_time", { length: 10 }).notNull(), // HH:MM
  duration_minutes: integer("duration_minutes").default(60).notNull(),
  meeting_url: text("meeting_url"),
  recording_url: text("recording_url"),
  status: varchar("status", { length: 30 }).default("SCHEDULED").notNull(), // SCHEDULED | RECORDED
  notes: text("notes"),
  created_at: timestamp("created_at").defaultNow().notNull(),
  updated_at: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * Daily Student Attendance Records in Neon PostgreSQL
 */
export const attendanceRecords = pgTable("attendance_records", {
  id: varchar("id", { length: 120 }).primaryKey(),
  teacher_id: varchar("teacher_id", { length: 100 }).notNull(),
  cohort_id: varchar("cohort_id", { length: 100 }),
  attendance_date: varchar("attendance_date", { length: 20 }).notNull(), // YYYY-MM-DD
  student_key: varchar("student_key", { length: 150 }).notNull(),
  student_name: varchar("student_name", { length: 255 }).notNull(),
  status: varchar("status", { length: 20 }).default("PRESENT").notNull(), // PRESENT | ABSENT | LATE
  updated_at: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * Cohort Announcements & Reminders in Neon PostgreSQL
 */
export const cohortAnnouncements = pgTable("cohort_announcements", {
  id: varchar("id", { length: 100 }).primaryKey(),
  teacher_id: varchar("teacher_id", { length: 100 }).notNull(),
  cohort_id: varchar("cohort_id", { length: 100 }),
  subject_code: varchar("subject_code", { length: 50 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  message: text("message").notNull(),
  priority: varchar("priority", { length: 20 }).default("NORMAL").notNull(), // NORMAL | IMPORTANT | URGENT
  event_date: varchar("event_date", { length: 20 }), // Optional YYYY-MM-DD (shown on Calendar)
  event_time: varchar("event_time", { length: 10 }), // Optional HH:MM
  is_pinned: boolean("is_pinned").default(false).notNull(),
  created_at: timestamp("created_at").defaultNow().notNull(),
  updated_at: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * Schools Directory in Neon PostgreSQL (optional dropdown selection for students)
 */
export const schools = pgTable("schools", {
  id: varchar("id", { length: 100 }).primaryKey(),
  name: varchar("name", { length: 200 }).notNull().unique(),
  city: varchar("city", { length: 100 }),
  country: varchar("country", { length: 100 }),
  is_active: boolean("is_active").default(true).notNull(),
  created_at: timestamp("created_at").defaultNow().notNull(),
});

/**
 * Parent-to-Student Links in Neon PostgreSQL (allows parents to monitor linked students)
 */
export const parentStudentLinks = pgTable("parent_student_links", {
  id: varchar("id", { length: 100 }).primaryKey(),
  parent_id: varchar("parent_id", { length: 100 }).notNull(),
  student_id: varchar("student_id", { length: 100 }).notNull(),
  relationship: varchar("relationship", { length: 50 }).default("parent").notNull(), // 'parent' | 'mother' | 'father' | 'guardian'
  status: varchar("status", { length: 30 }).default("active").notNull(), // 'active' | 'pending'
  linked_at: timestamp("linked_at").defaultNow().notNull(),
});
