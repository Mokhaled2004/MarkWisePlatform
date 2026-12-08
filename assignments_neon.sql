-- ==============================================================================
-- MarkWise Assignments & Student Submission Pipeline - Neon PostgreSQL Migration
-- ==============================================================================

-- 1. Create assignments table linked directly to teacher and cohort
CREATE TABLE IF NOT EXISTS assignments (
    id VARCHAR(100) PRIMARY KEY,
    access_code VARCHAR(30) UNIQUE NOT NULL,                       -- e.g. HW-0580-9X2F
    teacher_id VARCHAR(100) REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    cohort_id VARCHAR(100) REFERENCES teacher_cohorts(id) ON DELETE CASCADE NOT NULL,
    title VARCHAR(150) NOT NULL,
    description TEXT,
    subject_code VARCHAR(100) NOT NULL,                           -- Inherited automatically from cohort
    paper_id VARCHAR(100) REFERENCES exam_papers(id) ON DELETE SET NULL,
    total_marks INTEGER DEFAULT 75 NOT NULL,
    deadline TIMESTAMP WITH TIME ZONE NOT NULL,
    allow_late BOOLEAN DEFAULT TRUE NOT NULL,
    is_active BOOLEAN DEFAULT TRUE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- Index for instant querying by cohort or teacher
CREATE INDEX IF NOT EXISTS ix_assignments_cohort ON assignments(cohort_id);
CREATE INDEX IF NOT EXISTS ix_assignments_teacher ON assignments(teacher_id);
CREATE INDEX IF NOT EXISTS ix_assignments_code ON assignments(access_code);

-- 2. Enhance student_submissions table for assignment tracking and storage
ALTER TABLE student_submissions ADD COLUMN IF NOT EXISTS assignment_id VARCHAR(100) REFERENCES assignments(id) ON DELETE CASCADE;
ALTER TABLE student_submissions ADD COLUMN IF NOT EXISTS file_path VARCHAR(500);
ALTER TABLE student_submissions ADD COLUMN IF NOT EXISTS submission_status VARCHAR(30) DEFAULT 'PENDING_GRADING';
ALTER TABLE student_submissions ADD COLUMN IF NOT EXISTS is_late BOOLEAN DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS ix_student_submissions_assignment ON student_submissions(assignment_id);
