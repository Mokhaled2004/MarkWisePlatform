-- ==============================================================================
-- MarkWise Platform & Corrector - Neon PostgreSQL Schema Update
-- Fixes: VARCHAR(36) length truncation for prefixed UUIDs (usr_..., coh_..., tsl_...)
-- ==============================================================================

-- 1. Widen user IDs and profile fields
ALTER TABLE users ALTER COLUMN id TYPE VARCHAR(100);
ALTER TABLE users ALTER COLUMN teacher_code TYPE VARCHAR(50);
ALTER TABLE users ALTER COLUMN class_name TYPE VARCHAR(150);

-- 2. Widen cohort table IDs and codes
ALTER TABLE teacher_cohorts ALTER COLUMN id TYPE VARCHAR(100);
ALTER TABLE teacher_cohorts ALTER COLUMN teacher_id TYPE VARCHAR(100);
ALTER TABLE teacher_cohorts ALTER COLUMN subject_code TYPE VARCHAR(100);
ALTER TABLE teacher_cohorts ALTER COLUMN session_term TYPE VARCHAR(100);
ALTER TABLE teacher_cohorts ALTER COLUMN class_code TYPE VARCHAR(50);

-- 3. Widen student link IDs
ALTER TABLE teacher_student_links ALTER COLUMN id TYPE VARCHAR(100);
ALTER TABLE teacher_student_links ALTER COLUMN cohort_id TYPE VARCHAR(100);
ALTER TABLE teacher_student_links ALTER COLUMN teacher_id TYPE VARCHAR(100);
ALTER TABLE teacher_student_links ALTER COLUMN student_id TYPE VARCHAR(100);

-- 4. Widen submission reference IDs
ALTER TABLE student_submissions ALTER COLUMN user_id TYPE VARCHAR(100);
ALTER TABLE student_submissions ALTER COLUMN paper_id TYPE VARCHAR(100);

-- 5. Insert fallback demo teacher user
INSERT INTO users (id, email, full_name, role, auth_provider, credits, last_credit_reset, created_at, updated_at)
VALUES ('usr_teacher_default', 'teacher@markwise.ai', 'MarkWise Teacher', 'teacher', 'email', 250, NOW(), NOW(), NOW())
ON CONFLICT (id) DO NOTHING;
