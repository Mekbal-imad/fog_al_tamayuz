"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  AttendanceStatus,
  ExcuseStatus,
  Session,
  SESSION_TYPE_LABELS,
  ATTENDANCE_STATUS_LABELS,
  EXCUSE_STATUS_LABELS,
} from "@/lib/attendance-types";

type Student = {
  id: string;
  full_name: string;
  status: string;
};

type AttendanceDraft = {
  student_id: string;
  status: AttendanceStatus | "";
  excuse: string;
  excuse_status: ExcuseStatus;
  excuse_review_note: string;
  notes: string;
  makeup_due: boolean;
  makeup_completed: boolean;
};

const NO_SUPABASE = "إعدادات Supabase غير مكتملة.";

const emptyDraft = (studentId: string): AttendanceDraft => ({
  student_id: studentId,
  status: "",
  excuse: "",
  excuse_status: "not_required",
  excuse_review_note: "",
  notes: "",
  makeup_due: false,
  makeup_completed: false,
});

export default function AttendanceSessionPage() {
  const params = useParams();
  const sessionId = params.id as string;

  const [session, setSession] = useState<Session | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [records, setRecords] = useState<Record<string, AttendanceDraft>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    if (!supabase) {
      setError(NO_SUPABASE);
      setLoading(false);
      return;
    }

    const [sessionResult, studentsResult, attendanceResult] =
      await Promise.all([
        supabase.from("sessions").select("*").eq("id", sessionId).single(),

        supabase
          .from("students")
          .select("id,full_name,status")
          .eq("status", "active")
          .order("full_name", { ascending: true }),

        supabase.from("attendance").select("*").eq("session_id", sessionId),
      ]);

    if (sessionResult.error) {
      setError("تعذر تحميل بيانات الحصة.");
      setLoading(false);
      return;
    }

    if (studentsResult.error) {
      setError("تعذر تحميل قائمة الطلبة.");
      setLoading(false);
      return;
    }

    if (attendanceResult.error) {
      setError("تعذر تحميل سجلات الحضور.");
      setLoading(false);
      return;
    }

    const loadedSession = sessionResult.data as Session;
    const loadedStudents = (studentsResult.data || []) as Student[];

    setSession(loadedSession);
    setStudents(loadedStudents);

    const nextRecords: Record<string, AttendanceDraft> = {};

    loadedStudents.forEach((student) => {
      nextRecords[student.id] = emptyDraft(student.id);
    });

    (attendanceResult.data || []).forEach((record) => {
      if (!nextRecords[record.student_id]) return;

      nextRecords[record.student_id] = {
        student_id: record.student_id,
        status: record.status || "",
        excuse: record.excuse || "",
        excuse_status:
          record.excuse_status ||
          (record.status === "absent_excused" ? "pending" : "not_required"),
        excuse_review_note: record.excuse_review_note || "",
        notes: record.notes || "",
        makeup_due: Boolean(record.makeup_due),
        makeup_completed: Boolean(record.makeup_completed),
      };
    });

    setRecords(nextRecords);
    setLoading(false);
  }, [sessionId]);

  useEffect(() => {
    if (sessionId) void loadData();
  }, [sessionId, loadData]);

  function updateRecord(
    studentId: string,
    field: keyof AttendanceDraft,
    value: string | boolean
  ) {
    setRecords((previous) => {
      const current = previous[studentId] || emptyDraft(studentId);
      const updated = { ...current, [field]: value } as AttendanceDraft;

      if (field === "status") {
        if (value === "absent_excused") {
          updated.excuse_status =
            current.excuse_status === "not_required"
              ? "pending"
              : current.excuse_status;
        } else {
          updated.excuse_status = "not_required";
          updated.excuse = "";
          updated.excuse_review_note = "";
        }
      }

      return {
        ...previous,
        [studentId]: updated,
      };
    });
  }

  async function saveAttendance() {
    setSaving(true);
    setError("");
    setSuccess("");

    if (!supabase) {
      setError(NO_SUPABASE);
      setSaving(false);
      return;
    }

    const selectedRecords = Object.values(records).filter(
      (record) => record.status !== ""
    );

    if (selectedRecords.length === 0) {
      setError("لم تحدد حالة الحضور لأي طالب.");
      setSaving(false);
      return;
    }

    const invalidExcuse = selectedRecords.find(
      (record) =>
        record.status === "absent_excused" && !record.excuse.trim()
    );

    if (invalidExcuse) {
      setError("يجب كتابة سبب الغياب لكل طالب غائب بعذر.");
      setSaving(false);
      return;
    }

    const payload = selectedRecords.map((record) => ({
      session_id: sessionId,
      student_id: record.student_id,
      status: record.status,
      excuse:
        record.status === "absent_excused" ? record.excuse.trim() : null,
      excuse_status:
        record.status === "absent_excused"
          ? record.excuse_status
          : "not_required",
      excuse_review_note:
        record.status === "absent_excused"
          ? record.excuse_review_note.trim() || null
          : null,
      excuse_reviewed_at:
        record.status === "absent_excused" &&
        ["accepted", "rejected"].includes(record.excuse_status)
          ? new Date().toISOString()
          : null,
      makeup_due: record.makeup_due,
      makeup_completed: record.makeup_completed,
      notes: record.notes.trim() || null,
    }));

    const { error: saveError } = await supabase
      .from("attendance")
      .upsert(payload, {
        onConflict: "session_id,student_id",
      });

    if (saveError) {
      setError("تعذر حفظ الحضور: " + saveError.message);
      setSaving(false);
      return;
    }

    setSuccess(`تم حفظ سجلات ${selectedRecords.length} طالب بنجاح.`);

    setSaving(false);
    await loadData();
  }

  const counts = {
    present: 0,
    late: 0,
    absent: 0,
    unrecorded: 0,
  };

  Object.values(records).forEach((record) => {
    if (record.status === "present") counts.present++;
    else if (record.status === "late") counts.late++;
    else if (
      record.status === "absent_excused" ||
      record.status === "absent_unexcused"
    ) {
      counts.absent++;
    } else {
      counts.unrecorded++;
    }
  });

  if (loading) {
    return (
      <main dir="rtl" className="attendance-page">
        <p className="attendance-empty">جارٍ تحميل بيانات الحصة...</p>
      </main>
    );
  }

  if (!session) {
    return (
      <main dir="rtl" className="attendance-page">
        {error && <div className="attendance-alert error">{error}</div>}
        <div className="attendance-alert error">
          لم يتم العثور على هذه الحصة.
        </div>
        <Link href="/attendance">العودة إلى الحصص</Link>
      </main>
    );
  }

  return (
    <main dir="rtl" className="attendance-page">
      <header className="attendance-header">
        <div>
          <p className="attendance-eyebrow">إدارة الحضور والغياب</p>
          <h1>{session.title || SESSION_TYPE_LABELS[session.session_type]}</h1>
          <p>
            {SESSION_TYPE_LABELS[session.session_type]} ·{" "}
            {session.session_date}
          </p>
        </div>

        <Link href="/attendance" className="attendance-back">
          العودة إلى الحصص
        </Link>
      </header>

      {error && <div className="attendance-alert error">{error}</div>}
      {success && <div className="attendance-alert success">{success}</div>}

      <section className="attendance-summary">
        <div>
          <strong>{counts.present}</strong>
          <span>حاضر</span>
        </div>
        <div>
          <strong>{counts.late}</strong>
          <span>متأخر</span>
        </div>
        <div>
          <strong>{counts.absent}</strong>
          <span>غائب</span>
        </div>
        <div>
          <strong>{counts.unrecorded}</strong>
          <span>لم يسجل</span>
        </div>
      </section>

      <section className="attendance-panel">
        <div className="attendance-section-heading">
          <div>
            <h2>قائمة الطلبة</h2>
            <p>عدد الطلبة النشطين: {students.length}</p>
          </div>

          <button
            type="button"
            onClick={loadData}
            className="attendance-secondary"
          >
            تحديث البيانات
          </button>
        </div>

        {students.length === 0 ? (
          <p className="attendance-empty">لا يوجد طلبة نشطون في المنصة.</p>
        ) : (
          <div className="attendance-student-list">
            {students.map((student, index) => {
              const record = records[student.id] || emptyDraft(student.id);

              const isExcused = record.status === "absent_excused";

              return (
                <article
                  key={student.id}
                  className="attendance-student-card"
                >
                  <div className="attendance-student-heading">
                    <span className="attendance-student-number">
                      {index + 1}
                    </span>
                    <h3>{student.full_name}</h3>
                  </div>

                  <label className="attendance-field">
                    حالة الحضور
                    <select
                      value={record.status}
                      onChange={(e) =>
                        updateRecord(student.id, "status", e.target.value)
                      }
                    >
                      <option value="">لم يسجل بعد</option>

                      {Object.entries(ATTENDANCE_STATUS_LABELS).map(
                        ([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        )
                      )}
                    </select>
                  </label>

                  {isExcused && (
                    <div className="attendance-excuse-area">
                      <label className="attendance-field">
                        سبب الغياب
                        <textarea
                          rows={2}
                          value={record.excuse}
                          onChange={(e) =>
                            updateRecord(student.id, "excuse", e.target.value)
                          }
                          placeholder="اكتب عذر الطالب..."
                        />
                      </label>

                      <label className="attendance-field">
                        حالة مراجعة العذر
                        <select
                          value={record.excuse_status}
                          onChange={(e) =>
                            updateRecord(
                              student.id,
                              "excuse_status",
                              e.target.value
                            )
                          }
                        >
                          <option value="pending">قيد المراجعة</option>
                          <option value="accepted">مقبول</option>
                          <option value="rejected">مرفوض</option>
                        </select>
                      </label>

                      <p className="attendance-hint">
                        الحالة الحالية:{" "}
                        {EXCUSE_STATUS_LABELS[record.excuse_status]}
                      </p>

                      <label className="attendance-field">
                        ملاحظة المشرف على العذر
                        <textarea
                          rows={2}
                          value={record.excuse_review_note}
                          onChange={(e) =>
                            updateRecord(
                              student.id,
                              "excuse_review_note",
                              e.target.value
                            )
                          }
                          placeholder="ملاحظة اختيارية..."
                        />
                      </label>
                    </div>
                  )}

                  {(record.status === "absent_excused" ||
                    record.status === "absent_unexcused") && (
                    <div className="attendance-makeup">
                      <label>
                        <input
                          type="checkbox"
                          checked={record.makeup_due}
                          onChange={(e) =>
                            updateRecord(
                              student.id,
                              "makeup_due",
                              e.target.checked
                            )
                          }
                        />
                        عليه تعويض
                      </label>

                      <label>
                        <input
                          type="checkbox"
                          checked={record.makeup_completed}
                          onChange={(e) =>
                            updateRecord(
                              student.id,
                              "makeup_completed",
                              e.target.checked
                            )
                          }
                        />
                        أكمل التعويض
                      </label>
                    </div>
                  )}

                  <label className="attendance-field">
                    ملاحظات الحضور
                    <textarea
                      rows={2}
                      value={record.notes}
                      onChange={(e) =>
                        updateRecord(student.id, "notes", e.target.value)
                      }
                      placeholder="ملاحظات خاصة بالطالب في هذه الحصة..."
                    />
                  </label>
                </article>
              );
            })}
          </div>
        )}

        <div className="attendance-save-bar">
          <p>سيتم حفظ الطلبة الذين حددت لهم حالة حضور فقط.</p>

          <button
            type="button"
            onClick={saveAttendance}
            disabled={saving || students.length === 0}
            className="attendance-primary"
          >
            {saving ? "جارٍ حفظ السجلات..." : "حفظ سجلات الحضور"}
          </button>
        </div>
      </section>
    </main>
  );
}
