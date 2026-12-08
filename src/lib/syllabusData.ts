export interface SubUnitDetail {
  code: string;
  title: string;
  hours: number;
  specRefs: string[];
  objectives: string[];
}

export interface SyllabusChapterDetail {
  id: string;
  subjectCode: string;
  chapterNumber: string;
  title: string;
  estimatedHours?: number;
  description: string;
  subtopics: string[];
  specReferences?: string[];
  keywords?: string[];
  learningObjectives?: string[];
  teachingNotes?: string[];
  examinerTips?: string[];
  subUnits?: SubUnitDetail[];
}
