"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import {
  Session,
  SessionType,
  SESSION_TYPE_LABELS,
} from "@/lib/attendance-types";

type SessionStats = {
  present: number;
  late: number;
  absent: number;
  total: number;
};

const emptyStats: SessionStats = {
  present: 0,
  late: 0,
  absent: 0,
  total: 0,
};

const NO_SUPABASE = "إعدادات Supabase غير مكتملة.";

export default function AttendancePage() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [stats, setStats] = useState<Record<string, SessionStats>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [sessionDate, setSessionDate] = useState(
    new Date().toLocaleDateString("en-CA")
  );
  const [sessionType, setSessionType] = useState<SessionType>("revision");
  const [title, setTitle] = useState("");
  const [assignedEighths, setAssignedEighths] = useState("");
  const [sessionNotes, setSessionNotes] = useState("");

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setError("");

    if (!supabase) {
      setError(NO_SUPABASE);
      setLoading(false);
      return;
    }

    const { data, error: sessionsError } = await supabase
      .from("sessions")
      .select("*")
      .order("session_date", { ascending: false })
      .limit(100);

    if (sessionsError) {
      setError("تعذر تحميل الحصص: " + sessionsError.message);
      setLoading(false);
      return;
    }

    const rows = (data || []) as Session[];
    setSessions(rows);

    if (rows.length === 0) {
      setStats({});
      setLoading(false);
      return;
    }

    const ids = rows.map((session) => session.id);

    const { data: attendanceRows, error: attendanceError } = await supabase
      .from("attendance")
      .select("session_id,status")
      .in("session_id", ids);

    if (attendanceError) {
      setError("تم تحميل الحصص، لكن تعذر تحميل إحصائيات الحضور.");
    } else {
      const nextStats: Record<string, SessionStats> = {};

      rows.forEach((session) => {
        nextStats[session.id] = { ...emptyStats };
      });

      (attendanceRows || []).forEach((record) => {
        const current = nextStats[record.session_id];
        if (!current) return;

        current.total += 1;

        if (record.status === "present") current.present += 1;
        else if (record.status === "late") current.late += 1;
        else current.absent += 1;
      });

      setStats(nextStats);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  async function createSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");

    if (!supabase) {
      setError(NO_SUPABASE);
      setSaving(false);
      return;
    }

    const { data: authData, error: authError } = await supabase.auth.getUser();

    if (authError || !authData.user) {
      setError("يجب تسجيل الدخول لإنشاء حصة.");
      setSaving(false);
      return;
    }

    const payload: Record<string, unknown> = {
      session_date: sessionDate,
      session_type: sessionType,
      title: title.trim() || null,
      notes: sessionNotes.trim() || null,
      created_by: authData.user.id,
    };

    // The column is NOT NULL with a default of 2: leave it out when empty
    // so the database default applies instead of sending an explicit null.
    if (assignedEighths !== "") {
      payload.assigned_eighths = Number(assignedEighths);
    }

    const { error: insertError } = await supabase
      .from("sessions")
      .insert(payload);

    if (insertError) {
      setError("تعذر إنشاء الحصة: " + insertError.message);
      setSaving(false);
      return;
    }

    setTitle("");
    setAssignedEighths("");
    setSessionNotes("");
    setSuccess("تم إنشاء الحصة بنجاح.");
    setSaving(false);
    await loadSessions();
  }

  async function deleteSession(session: Session) {
    const confirmed = window.confirm(
      "هل أنت متأكد من حذف هذه الحصة؟\n" +
        "سيؤدي ذلك إلى حذف سجلات الحضور المرتبطة بها أيضًا."
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");

    if (!supabase) {
      setError(NO_SUPABASE);
      return;
    }

    const { error: deleteError } = await supabase
      .from("sessions")
      .delete()
      .eq("id", session.id);

    if (deleteError) {
      setError("تعذر حذف الحصة: " + deleteError.message);
      return;
    }

    setSuccess("تم حذف الحصة وسجلات حضورها المرتبطة.");
    await loadSessions();
  }

  return (
    <main dir="rtl" className="attendance-page">
      <header className="attendance-header">
        <div>
          <p className="attendance-eyebrow">منصة فوج التميز</p>
          <h1>إدارة الحضور والغياب</h1>
          <p>إنشاء الحصص ومتابعة حضور الطلبة.</p>
        </div>

        <Link href="/" className="attendance-back">
          العودة إلى الرئيسية
        </Link>
      </header>

      {error && <div className="attendance-alert error">{error}</div>}
      {success && <div className="attendance-alert success">{success}</div>}

      <section className="attendance-panel">
        <h2>إنشاء حصة جديدة</h2>

        <form onSubmit={createSession} className="attendance-form">
          <label>
            تاريخ الحصة
            <input
              type="date"
              value={sessionDate}
              onChange={(e) => setSessionDate(e.target.value)}
              required
            />
          </label>

          <label>
            نوع الحصة
            <select
              value={sessionType}
              onChange={(e) => setSessionType(e.target.value as SessionType)}
            >
              {Object.entries(SESSION_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <label>
            عنوان الحصة (اختياري)
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: مراجعة سورة الملك"
            />
          </label>

          <label>
            عدد الأثمان المقررة (اختياري)
            <input
              type="number"
              min="0"
              step="0.5"
              value={assignedEighths}
              onChange={(e) => setAssignedEighths(e.target.value)}
              placeholder="مثال: 2"
            />
          </label>

          <label className="attendance-full">
            ملاحظات الحصة
            <textarea
              value={sessionNotes}
              onChange={(e) => setSessionNotes(e.target.value)}
              rows={3}
              placeholder="ملاحظات إضافية..."
            />
          </label>

          <button
            type="submit"
            disabled={saving}
            className="attendance-primary"
          >
            {saving ? "جارٍ الإنشاء..." : "إنشاء الحصة"}
          </button>
        </form>
      </section>

      <section className="attendance-panel">
        <div className="attendance-section-heading">
          <div>
            <h2>سجل الحصص</h2>
            <p>آخر 100 حصة مسجلة في المنصة.</p>
          </div>

          <button
            type="button"
            onClick={loadSessions}
            className="attendance-secondary"
          >
            تحديث
          </button>
        </div>

        {loading ? (
          <p className="attendance-empty">جارٍ تحميل الحصص...</p>
        ) : sessions.length === 0 ? (
          <p className="attendance-empty">لا توجد حصص مسجلة حتى الآن.</p>
        ) : (
          <div className="attendance-session-list">
            {sessions.map((session) => {
              const itemStats = stats[session.id] || emptyStats;

              return (
                <article
                  key={session.id}
                  className="attendance-session-card"
                >
                  <div className="attendance-session-main">
                    <div>
                      <span className="attendance-type">
                        {SESSION_TYPE_LABELS[session.session_type]}
                      </span>
                      <h3>
                        {session.title ||
                          SESSION_TYPE_LABELS[session.session_type]}
                      </h3>
                      <p>
                        {new Date(
                          session.session_date + "T00:00:00"
                        ).toLocaleDateString("ar-DZ", {
                          year: "numeric",
                          month: "long",
                          day: "numeric",
                        })}
                      </p>
                    </div>

                    <div className="attendance-statistics">
                      <span>حاضر: {itemStats.present}</span>
                      <span>متأخر: {itemStats.late}</span>
                      <span>غائب: {itemStats.absent}</span>
                      <span>المسجلون: {itemStats.total}</span>
                    </div>
                  </div>

                  <div className="attendance-session-actions">
                    <Link
                      href={`/attendance/${session.id}`}
                      className="attendance-primary"
                    >
                      سجل الحضور
                    </Link>

                    <button
                      type="button"
                      onClick={() => deleteSession(session)}
                      className="attendance-danger"
                    >
                      حذف الحصة
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
