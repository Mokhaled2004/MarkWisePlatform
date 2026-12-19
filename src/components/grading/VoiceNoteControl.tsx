"use client";

import { useState, useRef, useEffect } from "react";
import { useToast } from "@/lib/context/NotificationContext";

export interface QuestionVoiceNote {
  path: string;
  content_type?: string;
  duration_sec?: number;
  created_at?: string;
}

interface VoiceNoteControlProps {
  submissionId?: string | null;
  questionIndex: number;
  voiceNote?: QuestionVoiceNote | null;
  canEdit: boolean;
  onChange?: (next: QuestionVoiceNote | null) => void;
}

export function VoiceNoteControl({
  submissionId,
  questionIndex,
  voiceNote,
  canEdit,
  onChange,
}: VoiceNoteControlProps) {
  const { toast } = useToast();
  const [recording, setRecording] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);

  const cleanupMedia = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => () => cleanupMedia(), []);

  if (!submissionId) return null;
  if (!canEdit && !voiceNote?.path) return null;

  const uploadBlob = async (blob: Blob, durationSec: number) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", blob, blob.type.includes("mp4") ? "note.m4a" : "note.webm");
      fd.append("questionIndex", String(questionIndex));
      fd.append("durationSec", String(Math.max(1, durationSec)));

      const res = await fetch(`/api/grading/${encodeURIComponent(submissionId)}/voice-note`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      onChange?.(data.voice_note);
      toast.success("Voice Note Saved", "Attached to this question for student & parent review.");
    } catch (err: unknown) {
      toast.error("Voice Note Failed", err instanceof Error ? err.message : "Could not save audio.");
    } finally {
      setUploading(false);
    }
  };

  const handleStartRecording = async () => {
    if (recording || uploading) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      toast.error("Microphone Unavailable", "This browser does not support audio recording.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const preferredMime =
        typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      startTimeRef.current = Date.now();
      setElapsedSec(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const dur = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
        const mimeType = recorder.mimeType || preferredMime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mimeType });
        cleanupMedia();
        setRecording(false);
        if (blob.size > 0) void uploadBlob(blob, dur);
      };

      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        const sec = Math.floor((Date.now() - startTimeRef.current) / 1000);
        setElapsedSec(sec);
        if (sec >= 60 && recorderRef.current?.state === "recording") {
          recorderRef.current.stop();
        }
      }, 250);
    } catch {
      cleanupMedia();
      toast.error("Mic Permission Denied", "Allow microphone access to record voice feedback.");
    }
  };

  const handleStopRecording = () => {
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.stop();
    }
  };

  const handleDelete = async () => {
    setUploading(true);
    try {
      const res = await fetch(
        `/api/grading/${encodeURIComponent(submissionId)}/voice-note?q=${questionIndex}`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Failed to remove voice note");
      onChange?.(null);
      toast.info("Voice Note Removed", "Audio feedback deleted.");
    } catch (err: unknown) {
      toast.error("Delete Failed", err instanceof Error ? err.message : "Could not delete voice note.");
    } finally {
      setUploading(false);
    }
  };

  const audioSrc = `/api/grading/${encodeURIComponent(submissionId)}/voice-note?q=${questionIndex}&t=${encodeURIComponent(
    voiceNote?.created_at || ""
  )}`;

  return (
    <div className="pt-1.5 flex flex-wrap items-center gap-2">
      {voiceNote?.path ? (
        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-secondary/5 border border-secondary/15">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-secondary">
            Teacher Voice Note
          </span>
          <audio controls preload="none" src={audioSrc} className="h-7 max-w-[210px]" />
          {canEdit && (
            <button
              type="button"
              disabled={uploading}
              onClick={handleDelete}
              className="w-5 h-5 rounded-full bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 text-[11px] font-bold flex items-center justify-center cursor-pointer"
              title="Delete voice note"
              aria-label="Delete voice note"
            >
              ×
            </button>
          )}
        </div>
      ) : canEdit ? (
        recording ? (
          <button
            type="button"
            onClick={handleStopRecording}
            className="px-3 py-1 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold inline-flex items-center gap-1.5 cursor-pointer animate-pulse"
          >
            <span className="w-2 h-2 rounded-full bg-white" />
            <span>Stop ({elapsedSec}s)</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={uploading}
            onClick={handleStartRecording}
            className="px-2.5 py-1 rounded-full bg-surface hover:bg-surface-hover border border-border text-[10px] font-bold text-foreground inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Record up to 60s voice feedback for student & parent"
          >
            <svg className="w-3 h-3 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
            </svg>
            <span>{uploading ? "Saving audio..." : "Voice Note"}</span>
          </button>
        )
      ) : null}
    </div>
  );
}
