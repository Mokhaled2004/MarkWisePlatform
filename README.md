# MarkWise Platform (`MarkWisePlatform`)

Full-featured AI grading, cohort management, and analytics platform for teachers, tutors, and schools.

## Implemented Features

### Cohort & Classroom Management
- Multi-cohort workspaces (`cohorts`, `cohorts/join`, `schools`)
- Student roster management with **CSV/batch student import** (`/api/students/batch`) & individual student analysis (`/api/students/analysis`)
- **Attendance**, **Calendar**, **Announcements**, and **Recordings / Resources** management
- **Leaderboard** (`/dashboard/leaderboard`) & **Usage / Plan** tracking (`/dashboard/usage`)

### Assignments, Exams & Grading
- **Assignments & Online Submission Links**: Shareable `/submit/[code]` upload links + teacher **offline script upload** (`/api/assignments/offline-upload`)
- **Classified Worksheets** (`/dashboard/classified`) & **Exams / Past Papers** (`/dashboard/exams`) with Grade Boundaries & Question Papers
- **AI Grading Pipeline** (`/dashboard/grading`, `/api/grading/queue`, `/api/grading/run`)

### Reports, Mistake Bank & Parent Portal
- **12-Column Bento Dashboard**: Signature L-shaped merged card, Score Progression, Top Weak Areas, Recent Submissions, and Paper Quota
- **Reports**: Diagnostic PDFs, Marked Paper PDFs with B2 cache, Examiner Audit Appendix, and **Student Progress PDFs** (`/api/reports/student-progress-pdf`)
- **Parent / Guardian Portal**: Shareable parent links (`/api/parents/links`, `/api/parents/overview`) & dedicated **Parent Report PDFs** (`/api/reports/[id]/parent-pdf`)
- **Mistake Bank** (`/dashboard/mistakes`) with resolution tracking (`/api/mistakes/resolve`)
- **Custom Stamper Studio** (`/dashboard/stamper`) for teacher-branded red-ink marks & stamps
- **Syllabus Manager** (`/dashboard/syllabus`) with custom syllabus chapter support

---

## New Overpowered Features to Build Next

1. **Class Heatmap (Question × Student Matrix)**
   - Instant color-coded grid (`Q1..Q7` vs. every student in the cohort) so teachers see in 2 seconds which question/sub-part the whole class failed and need reteaching.
2. **Bulk Whole-Class PDF Splitter (Auto-Match Students)**
   - Drop one 200-page scanned stack from a physical mock exam; AI reads the cover/name on page 1 of each script, splits it per student, and queues all 30 gradings in parallel.
3. **Teacher Mark Override & Moderation Audit Trail**
   - Let teachers adjust any AI-awarded mark or add a voice/text comment on a specific part before clicking **Release to Students & Parents**.
4. **Auto-Generated Reteach Lesson / Class Practice Pack**
   - One click from the Mistake Bank to compile a printable PDF worksheet of the top 5 questions the *entire cohort* lost the most marks on.
5. **Cross-Cohort & Multi-Term Benchmarking**
   - Compare *Cohort A vs. Cohort B* or *Jan Mock vs. May Mock* pass rates and grade distributions across a school.
6. **Automated WhatsApp / Email Parent Digest**
   - Scheduled summary sent to linked parents with attendance, latest graded paper score, and top weak chapter.
