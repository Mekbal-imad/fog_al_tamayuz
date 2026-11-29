export type SessionType =
  | "revision"
  | "memorization"
  | "exam"
  | "other";

export type AttendanceStatus =
  | "present"
  | "absent_excused"
  | "absent_unexcused"
  | "late";

export type ExcuseStatus =
  | "not_required"
  | "pending"
  | "accepted"
  | "rejected";

export type Session = {
  id: string;
  session_date: string;
  session_type: SessionType;
  title: string | null;
  assigned_eighths: number | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
};

export type AttendanceRecord = {
  id?: string;
  session_id: string;
  student_id: string;
  status: AttendanceStatus;
  excuse: string | null;
  makeup_due: boolean;
  makeup_completed: boolean;
  notes: string | null;
  excuse_status: ExcuseStatus;
  excuse_reviewed_at?: string | null;
  excuse_review_note?: string | null;
};

export const SESSION_TYPE_LABELS: Record<SessionType, string> = {
  revision: "مراجعة",
  memorization: "حفظ جديد",
  exam: "اختبار",
  other: "نشاط آخر",
};

export const ATTENDANCE_STATUS_LABELS: Record<
  AttendanceStatus,
  string
> = {
  present: "حاضر",
  late: "متأخر",
  absent_excused: "غائب بعذر",
  absent_unexcused: "غائب دون عذر",
};

export const EXCUSE_STATUS_LABELS: Record<ExcuseStatus, string> = {
  not_required: "لا يحتاج مراجعة",
  pending: "قيد المراجعة",
  accepted: "مقبول",
  rejected: "مرفوض",
};
