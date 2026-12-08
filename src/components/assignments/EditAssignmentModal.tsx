"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CatLoader } from "@/components/ui/CatLoader";
import { DateTimePicker } from "@/components/ui/DateTimePicker";
import { useToast } from "@/lib/context/NotificationContext";
import { ResourceAttachmentsEditor, ResourceItem } from "@/components/assignments/ResourceAttachmentsEditor";

interface EditAssignmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  assignment: {
    id?: string;
    access_code: string;
    title: string;
    description?: string;
    type?: string;
    is_online?: boolean;
    resources?: ResourceItem[];
    total_marks: number;
    deadline: string;
    allow_late: boolean;
    is_active: boolean;
  } | null;
}

export function EditAssignmentModal({
  isOpen,
  onClose,
  onSuccess,
  assignment,
}: EditAssignmentModalProps) {
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [taskType, setTaskType] = useState<"exam" | "quiz" | "classified" | "pastpaper">("exam");
  const [isOnline, setIsOnline] = useState(true);
  const [totalMarks, setTotalMarks] = useState("100");
  const [deadline, setDeadline] = useState("");
  const [allowLate, setAllowLate] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (assignment) {
      setTitle(assignment.title || "");
      setDescription(assignment.description || "");
      const t = (assignment.type || "exam").toLowerCase();
      setTaskType(
        t === "quiz" || t === "classified" || t === "pastpaper" ? t : "exam"
      );
      setIsOnline(assignment.is_online !== false);
      setTotalMarks(String(assignment.total_marks || 100));
      setDeadline(assignment.deadline || "");
      setAllowLate(assignment.allow_late);
      setIsActive(assignment.is_active);
      setResources(Array.isArray(assignment.resources) ? assignment.resources : []);
    }
  }, [assignment, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignment) return;
    setIsSaving(true);
    try {
      const res = await fetch(
        `/api/assignments?code=${encodeURIComponent(assignment.access_code)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: title.trim(),
            description: description.trim() || null,
            type: taskType,
            is_online: isOnline,
            total_marks: parseInt(totalMarks, 10) || 100,
            deadline: deadline ? new Date(deadline).toISOString() : undefined,
            allow_late: allowLate,
            is_active: isActive,
            resources,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update task");
      toast.success("Updated", `${title.trim()} saved.`);
      onSuccess();
      onClose();
    } catch (err: unknown) {
      toast.error("Update Failed", err instanceof Error ? err.message : "Could not save changes.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && assignment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-secondary/40 backdrop-blur-xs"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            className="relative w-full max-w-lg bg-surface rounded-4xl border border-border/80 shadow-2xl p-6 sm:p-7 z-10 max-h-[90vh] overflow-y-auto no-scrollbar space-y-5"
          >
            <button
              type="button"
              onClick={onClose}
              className="absolute top-6 right-6 w-9 h-9 rounded-full bg-surface-hover hover:bg-muted-light border border-border flex items-center justify-center text-muted hover:text-foreground cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <div>
              <span className="px-3 py-1 rounded-full bg-primary/10 text-primary text-[10px] font-extrabold uppercase tracking-wider">
                Edit Task · {assignment.access_code}
              </span>
              <h2 className="text-xl font-extrabold text-foreground mt-2">Update Parameters</h2>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-2xl bg-background border border-border text-xs text-foreground outline-hidden focus:border-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-2xl bg-background border border-border text-xs text-foreground outline-hidden focus:border-primary resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-foreground mb-1.5">
                    {taskType === "exam" || taskType === "quiz" ? "Assessment Type" : "Task Type"}
                  </label>
                  <div className="flex rounded-2xl bg-background border border-border p-1 gap-1">
                    {taskType === "exam" || taskType === "quiz" ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setTaskType("exam")}
                          className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                            taskType === "exam" ? "bg-secondary text-white" : "text-muted hover:text-foreground"
                          }`}
                        >
                          Mock Exam
                        </button>
                        <button
                          type="button"
                          onClick={() => setTaskType("quiz")}
                          className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                            taskType === "quiz" ? "bg-secondary text-white" : "text-muted hover:text-foreground"
                          }`}
                        >
                          Quiz
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setTaskType("classified")}
                          className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                            taskType === "classified" ? "bg-secondary text-white" : "text-muted hover:text-foreground"
                          }`}
                        >
                          Classified HW
                        </button>
                        <button
                          type="button"
                          onClick={() => setTaskType("pastpaper")}
                          className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                            taskType === "pastpaper" ? "bg-secondary text-white" : "text-muted hover:text-foreground"
                          }`}
                        >
                          Past Paper
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground mb-1.5">Submission Mode</label>
                  <div className="flex rounded-2xl bg-background border border-border p-1 gap-1">
                    <button
                      type="button"
                      onClick={() => setIsOnline(true)}
                      className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        isOnline ? "bg-secondary text-white" : "text-muted hover:text-foreground"
                      }`}
                    >
                      Online
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsOnline(false)}
                      className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        !isOnline ? "bg-secondary text-white" : "text-muted hover:text-foreground"
                      }`}
                    >
                      Offline
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-foreground mb-1.5">Deadline</label>
                  <DateTimePicker value={deadline} onChange={setDeadline} />
                </div>
                <div>
                  <label className="block text-xs font-bold text-foreground mb-1.5">Total Marks</label>
                  <input
                    type="number"
                    min={1}
                    max={300}
                    value={totalMarks}
                    onChange={(e) => setTotalMarks(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-2xl bg-background border border-border text-xs text-foreground outline-hidden focus:border-primary"
                  />
                </div>
              </div>

              {isOnline && (
                <>
                  <div className="flex items-center justify-between p-3.5 rounded-2xl bg-surface-hover border border-border/80">
                    <div>
                      <p className="text-xs font-bold text-foreground">Dropzone Active</p>
                      <p className="text-[11px] text-muted">Allow students to upload submissions.</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="w-4 h-4 accent-primary rounded cursor-pointer"
                    />
                  </div>

                  <div className="flex items-center justify-between p-3.5 rounded-2xl bg-surface-hover border border-border/80">
                    <div>
                      <p className="text-xs font-bold text-foreground">Allow Late Submissions</p>
                      <p className="text-[11px] text-muted">Mark uploads after deadline as Late.</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={allowLate}
                      onChange={(e) => setAllowLate(e.target.checked)}
                      className="w-4 h-4 accent-primary rounded cursor-pointer"
                    />
                  </div>
                </>
              )}

              <ResourceAttachmentsEditor
                scope="assignments"
                ownerId={assignment?.id || assignment?.access_code || "general"}
                resources={resources}
                onChange={setResources}
              />

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-full border border-border text-xs font-bold text-muted cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold cursor-pointer flex items-center gap-2"
                >
                  {isSaving ? <CatLoader inline size="sm" text="Saving..." /> : <span>Save Changes</span>}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
