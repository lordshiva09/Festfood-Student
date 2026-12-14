import React, { useState, useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  X,
  CheckCircle2,
  XCircle,
  Edit3,
  Save,
  Trash2,
  Mail,
  QrCode,
  ExternalLink,
  Clock,
  AlertTriangle,
} from 'lucide-react';
import { api, resolveUploadUrl } from '../lib/api';
import {
  YEARS_OF_STUDY,
  REGISTRATION_TYPES,
  FEST_EVENTS,
} from '../lib/formOptions';

export default function RegistrationDetailModal({
  registrationId,
  onClose,
  onChanged,
}) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({});

  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [sendRejectionEmail, setSendRejectionEmail] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [latestPreviewUrl, setLatestPreviewUrl] = useState('');
  const [actionTone, setActionTone] = useState('success'); // 'success' | 'warning' | 'error'
  const [photoError, setPhotoError] = useState(false);

  const loadDetails = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getAdminRegistrationDetails(registrationId);
      setData(res);
      const r = res.registration;
      setEditForm({
        firstName: r.first_name,
        lastName: r.last_name,
        addressLocation: r.address_location,
        email: r.email,
        mobileNumber: r.mobile_number,
        whatsappNumber: r.whatsapp_number,
        collegeName: r.college_name,
        department: r.department,
        yearOfStudy: r.year_of_study,
        course: r.course,
        rollNumber: r.roll_number,
        registrationType: r.registration_type,
        teamName: r.team_name || '',
        events: r.events || [],
        otherEventNote: r.other_event_note || '',
      });
    } catch (err) {
      setError(err.message || 'Failed to load student details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetails();
  }, [registrationId]);

  const getEmailDomainWarning = (email) => {
    const low = String(email || '').trim().toLowerCase();
    const typoMatch = low.match(
      /@(gamil\.com|gmial\.com|gnail\.com|gmaill\.com|gmal\.com|gmail\.con|yaho\.com|outlok\.com)$/
    );
    if (typoMatch) {
      return `Warning: "${low}" looks like a typo (did you mean @gmail.com?). Edit the email before resending.`;
    }
    return '';
  };

  const formatEmailOutcomeMessage = (prefix, emailDelivery, email) => {
    const status = emailDelivery?.deliveryStatus;
    const typoWarn = getEmailDomainWarning(email);
    if (status === 'SENT') {
      setActionTone(typoWarn ? 'warning' : 'success');
      return `${prefix} Email submitted to ${email} via ${emailDelivery.provider?.toUpperCase()}.${
        typoWarn ? ` ${typoWarn}` : ' (If not in Inbox, ask student to check Spam/Promotions or share the pass link below.)'
      }`;
    }
    if (status === 'FAILED') {
      setActionTone('error');
      return `${prefix} Email delivery FAILED: ${emailDelivery.errorMessage || 'Check Email Settings tab.'}`;
    }
    setActionTone('warning');
    return `${prefix} Preview Mode Only: email was NOT sent to Gmail because SMTP/Resend/Apps Script is not configured yet (open Email Settings tab to enable real delivery, or use the pass link below).`;
  };

  const handleApprove = async () => {
    setBusy(true);
    setError('');
    setActionMsg('');
    try {
      const res = await api.approveRegistration(registrationId);
      const passLink = res.verificationUrl || res.emailDelivery?.verificationUrlPreview;
      if (passLink) {
        setLatestPreviewUrl(passLink);
      }
      setActionMsg(
        formatEmailOutcomeMessage('Registration APPROVED and QR issued.', res.emailDelivery, res.email)
      );
      await loadDetails();
      onChanged();
    } catch (err) {
      setError(err.message || 'Approval failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendEmail = async () => {
    setBusy(true);
    setError('');
    setActionMsg('');
    try {
      const res = await api.resendApprovalEmail(registrationId);
      const passLink = res.verificationUrl || res.emailDelivery?.verificationUrlPreview;
      if (passLink) {
        setLatestPreviewUrl(passLink);
      }
      setActionMsg(
        formatEmailOutcomeMessage('Fresh verification link generated.', res.emailDelivery, res.email)
      );
      await loadDetails();
    } catch (err) {
      setError(err.message || 'Could not resend email.');
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    setBusy(true);
    setError('');
    setActionMsg('');
    try {
      await api.rejectRegistration(registrationId, {
        reason: rejectReason,
        sendEmail: sendRejectionEmail,
      });
      setShowRejectBox(false);
      setActionMsg('Registration marked as REJECTED. No QR code was generated.');
      await loadDetails();
      onChanged();
    } catch (err) {
      setError(err.message || 'Rejection failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setActionMsg('');
    try {
      await api.updateAdminRegistration(registrationId, editForm);
      setEditing(false);
      setActionMsg('Student details updated successfully.');
      await loadDetails();
      onChanged();
    } catch (err) {
      setError(err.message || 'Failed to update registration.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    setError('');
    try {
      await api.deleteRegistration(registrationId);
      onChanged();
      onClose();
    } catch (err) {
      setError(err.message || 'Delete failed.');
      setBusy(false);
    }
  };

  const reg = data?.registration;
  const photoUrl = resolveUploadUrl(reg?.photo_path);

  const toggleEditEvent = (evName) => {
    setEditForm((prev) => {
      const has = prev.events.includes(evName);
      return {
        ...prev,
        events: has ? prev.events.filter((x) => x !== evName) : [...prev.events, evName],
      };
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white w-full max-w-3xl rounded-3xl shadow-2xl border border-emerald-900/10 overflow-hidden my-8">
        {/* Header */}
        <div className="bg-[#004D32] text-white px-6 py-4 flex items-center justify-between gap-4">
          <div>
            <div className="text-xs uppercase tracking-wider text-emerald-200 font-bold">
              Student Registration Record
            </div>
            <h2 className="text-lg font-extrabold">
              {reg ? `${reg.full_name} (${reg.registration_code})` : 'Loading...'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 max-h-[82vh] overflow-y-auto space-y-5">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Loading complete student profile...
            </div>
          ) : !reg ? (
            <div className="py-8 text-center text-red-600 text-sm">{error}</div>
          ) : (
            <>
              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-800">
                  {error}
                </div>
              )}

              {actionMsg && (
                <div
                  className={`rounded-xl border px-4 py-3 text-xs font-bold space-y-1.5 ${
                    actionTone === 'error'
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : actionTone === 'warning'
                      ? 'bg-amber-50 border-amber-200 text-amber-950'
                      : 'bg-[#DDF8EC] border-emerald-300 text-[#004D32]'
                  }`}
                >
                  <div>{actionMsg}</div>
                  {latestPreviewUrl && (
                    <div className="pt-1 flex flex-wrap items-center gap-3">
                      <a
                        href={latestPreviewUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#00845A] underline"
                      >
                        Open Student FestPass Link <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => navigator.clipboard?.writeText(latestPreviewUrl)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[#172033] text-[11px] font-bold cursor-pointer"
                      >
                        Copy Pass Link
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Status & Quick Actions Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[#F4FAF7] border border-emerald-100">
                <div className="flex items-center gap-3">
                  {photoUrl && !photoError ? (
                    <img
                      src={photoUrl}
                      alt={reg.full_name}
                      onError={() => setPhotoError(true)}
                      className="w-14 h-14 rounded-2xl object-cover border border-emerald-200"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-2xl bg-[#004D32] text-white font-extrabold text-lg flex items-center justify-center">
                      {reg.full_name?.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                        reg.status === 'APPROVED'
                          ? 'bg-[#DDF8EC] text-[#004D32]'
                          : reg.status === 'REJECTED'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {reg.status}
                    </span>
                    <div className="text-xs text-slate-500 mt-1">
                      Submitted {new Date(reg.created_at).toLocaleString()}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {reg.status === 'PENDING' && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleApprove}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#00845A] hover:bg-[#004D32] text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        APPROVE
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setShowRejectBox((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-4 h-4" />
                        REJECT
                      </button>
                    </>
                  )}

                  {reg.status === 'REJECTED' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleApprove}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#00845A] hover:bg-[#004D32] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Re-Approve &amp; Issue Pass
                    </button>
                  )}

                  {reg.status === 'APPROVED' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleResendEmail}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#004D32] hover:bg-[#00845A] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      Resend Pass Email
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setEditing((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    {editing ? 'Cancel Edit' : 'Edit'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-bold text-red-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>

              {/* Reject Reason Drawer */}
              {showRejectBox && (
                <div className="p-4 rounded-2xl bg-red-50 border border-red-200 space-y-3">
                  <div className="text-xs font-extrabold text-red-900">
                    Confirm Rejection for {reg.full_name}
                  </div>
                  <input
                    type="text"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Optional reason (e.g., invalid roll number or duplicate entry)"
                    className="w-full rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs"
                  />
                  <label className="flex items-center gap-2 text-xs text-red-900 font-medium">
                    <input
                      type="checkbox"
                      checked={sendRejectionEmail}
                      onChange={(e) => setSendRejectionEmail(e.target.checked)}
                      className="accent-red-600"
                    />
                    Also send rejection notification email to {reg.email}
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleReject}
                      className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Confirm Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRejectBox(false)}
                      className="px-3 py-2 rounded-xl bg-white border border-red-200 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Delete Confirmation Box */}
              {confirmDelete && (
                <div className="p-4 rounded-2xl bg-red-50 border-2 border-red-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-xs text-red-900">
                    <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
                    <div>
                      <strong>Delete this registration permanently?</strong>
                      <p className="text-red-700 mt-0.5">
                        This deletes {reg.full_name} ({reg.registration_code}) and any associated QR
                        pass. Historical scan log entries are preserved.
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleDelete}
                      className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Yes, Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Edit Form OR Read-Only Student Details */}
              {editing ? (
                <form onSubmit={handleSaveEdit} className="space-y-4 border border-slate-200 rounded-2xl p-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">First / Full Name</label>
                      <input
                        type="text"
                        required
                        value={editForm.firstName}
                        onChange={(e) => setEditForm({ ...editForm, firstName: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Last Name</label>
                      <input
                        type="text"
                        required
                        value={editForm.lastName}
                        onChange={(e) => setEditForm({ ...editForm, lastName: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Email</label>
                      <input
                        type="email"
                        required
                        value={editForm.email}
                        onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Mobile Number</label>
                      <input
                        type="text"
                        required
                        value={editForm.mobileNumber}
                        onChange={(e) => setEditForm({ ...editForm, mobileNumber: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">WhatsApp Number</label>
                      <input
                        type="text"
                        required
                        value={editForm.whatsappNumber}
                        onChange={(e) => setEditForm({ ...editForm, whatsappNumber: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Roll Number</label>
                      <input
                        type="text"
                        required
                        value={editForm.rollNumber}
                        onChange={(e) => setEditForm({ ...editForm, rollNumber: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-600 mb-1">Address / Location</label>
                      <input
                        type="text"
                        required
                        value={editForm.addressLocation}
                        onChange={(e) => setEditForm({ ...editForm, addressLocation: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-600 mb-1">University &amp; College</label>
                      <input
                        type="text"
                        required
                        value={editForm.collegeName}
                        onChange={(e) => setEditForm({ ...editForm, collegeName: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Department</label>
                      <input
                        type="text"
                        required
                        value={editForm.department}
                        onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Course</label>
                      <input
                        type="text"
                        required
                        value={editForm.course}
                        onChange={(e) => setEditForm({ ...editForm, course: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Year of Study</label>
                      <select
                        value={editForm.yearOfStudy}
                        onChange={(e) => setEditForm({ ...editForm, yearOfStudy: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      >
                        {YEARS_OF_STUDY.map((y) => (
                          <option key={y} value={y}>{y}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Registration Type</label>
                      <select
                        value={editForm.registrationType}
                        onChange={(e) => setEditForm({ ...editForm, registrationType: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      >
                        {REGISTRATION_TYPES.map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1.5">Events</label>
                    <div className="flex flex-wrap gap-2">
                      {FEST_EVENTS.map((ev) => (
                        <label
                          key={ev}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 text-xs cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={editForm.events.includes(ev)}
                            onChange={() => toggleEditEvent(ev)}
                            className="accent-[#00845A]"
                          />
                          {ev}
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#00845A] text-white text-xs font-bold cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Save Changes
                    </button>
                  </div>
                </form>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-2xl border border-slate-100 bg-slate-50/60">
                    <div className="text-slate-400 font-semibold">Full Name</div>
                    <div className="text-sm font-bold text-[#172033] mt-0.5">{reg.full_name}</div>
                  </div>
                  <div className="p-3.5 rounded-2xl border border-slate-100 bg-slate-50/60">
                    <div className="text-slate-400 font-semibold">Registration ID</div>
                    <div className="text-sm font-bold font-mono text-[#004D32] mt-0.5">
                      {reg.registration_code}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl border border-slate-100 bg-slate-50/60">
                    <div className="text-slate-400 font-semibold">Email</div>
                    <div className="font-bold text-[#172033] mt-0.5 break-all">{reg.email}</div>
                  </div>
                  <div className="p-3.5 rounded-2xl border border-slate-100 bg-slate-50/60">
                    <div className="text-slate-400 font-semibold">Mobile / WhatsApp</div>
                    <div className="font-bold text-[#172033] mt-0.5">
                      {reg.mobile_number} / {reg.whatsapp_number}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl border border-slate-100 bg-slate-50/60 sm:col-span-2">
                    <div className="text-slate-400 font-semibold">Address / Location</div>
                    <div className="font-bold text-[#172033] mt-0.5">{reg.address_location}</div>
                  </div>
                  <div className="p-3.5 rounded-2xl border border-slate-100 bg-slate-50/60 sm:col-span-2">
                    <div className="text-slate-400 font-semibold">University &amp; College</div>
                    <div className="font-bold text-[#172033] mt-0.5">{reg.college_name}</div>
                  </div>
                  <div className="p-3.5 rounded-2xl border border-slate-100 bg-slate-50/60">
                    <div className="text-slate-400 font-semibold">Course &amp; Department</div>
                    <div className="font-bold text-[#172033] mt-0.5">
                      {reg.course} &middot; {reg.department}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl border border-slate-100 bg-slate-50/60">
                    <div className="text-slate-400 font-semibold">Year &amp; Roll Number</div>
                    <div className="font-bold text-[#172033] mt-0.5">
                      {reg.year_of_study} &middot; {reg.roll_number}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl border border-slate-100 bg-slate-50/60">
                    <div className="text-slate-400 font-semibold">Registration Type</div>
                    <div className="font-bold text-[#172033] mt-0.5">
                      {reg.registration_type}
                      {reg.team_name ? ` (${reg.team_name})` : ''}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl border border-slate-100 bg-slate-50/60">
                    <div className="text-slate-400 font-semibold">Selected Events</div>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {(reg.events || []).map((ev) => (
                        <span
                          key={ev}
                          className="px-2 py-0.5 rounded-full bg-[#DDF8EC] text-[#004D32] font-bold text-[11px]"
                        >
                          {ev}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Food QR & Digital Pass Preview */}
              {reg.qr_code_id ? (
                <div className="p-4 sm:p-5 rounded-2xl border border-emerald-200 bg-[#F4FAF7] flex flex-col sm:flex-row items-center gap-5">
                  <div className="bg-white rounded-2xl p-3 border border-emerald-200 shadow-xs shrink-0 flex flex-col items-center">
                    {reg.qr_payload && reg.qr_is_active && reg.scan_count < reg.max_scans ? (
                      <QRCodeSVG
                        value={reg.qr_payload}
                        size={148}
                        level="M"
                        bgColor="#FFFFFF"
                        fgColor="#0F172A"
                      />
                    ) : reg.qr_payload ? (
                      <div className="relative flex flex-col items-center">
                        <div className="opacity-35">
                          <QRCodeSVG
                            value={reg.qr_payload}
                            size={148}
                            level="M"
                            bgColor="#FFFFFF"
                            fgColor="#0F172A"
                          />
                        </div>
                        <span className="mt-1.5 px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-extrabold">
                          {reg.qr_status === 'EXHAUSTED' || reg.scan_count >= reg.max_scans
                            ? 'LIMIT REACHED'
                            : reg.qr_status}
                        </span>
                      </div>
                    ) : (
                      <div className="w-[148px] h-[148px] flex items-center justify-center text-slate-400">
                        <QrCode className="w-12 h-12" />
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-2 text-xs text-center sm:text-left">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#DDF8EC] text-[#004D32] font-extrabold text-[11px]">
                      <QrCode className="w-3.5 h-3.5" />
                      Food Collection QR ({reg.qr_status})
                    </div>
                    <div className="text-sm font-extrabold text-[#172033]">
                      {reg.full_name} &middot;{' '}
                      <span className="font-mono text-[#004D32]">{reg.registration_code}</span>
                    </div>
                    <div className="text-slate-600 font-mono text-[11px]">
                      Ref: {reg.token_preview}
                    </div>
                    <div className="font-extrabold text-[#172033]">
                      {reg.scan_count} / {reg.max_scans} Scans Used (
                      {Math.max((reg.max_scans ?? 3) - (reg.scan_count ?? 0), 0)} remaining)
                    </div>
                    {(latestPreviewUrl || data.emailLogs?.find((m) => m.verification_url_preview)?.verification_url_preview) && (
                      <div className="pt-1">
                        <a
                          href={
                            latestPreviewUrl ||
                            data.emailLogs.find((m) => m.verification_url_preview).verification_url_preview
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#004D32] hover:bg-[#00845A] text-white font-bold text-[11px]"
                        >
                          Open Student ID &amp; QR Pass <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-2xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500 flex items-center gap-2.5">
                  <QrCode className="w-5 h-5 text-slate-400 shrink-0" />
                  <span>
                    QR Code has not been generated yet. Click <strong>APPROVE</strong> above to
                    issue this student&apos;s Digital Pass &amp; 3-Scan Food QR.
                  </span>
                </div>
              )}

              {/* Email Delivery Logs */}
              {data.emailLogs && data.emailLogs.length > 0 && (
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2">
                    Email Notifications
                  </h3>
                  <div className="space-y-2">
                    {data.emailLogs.map((mail) => (
                      <div
                        key={mail.id}
                        className="p-3 rounded-xl border border-slate-100 bg-slate-50 text-xs flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <span className="font-bold text-[#172033]">{mail.subject}</span>
                          <span className="text-slate-500 ml-2">
                            ({mail.provider} &middot; {mail.delivery_status})
                          </span>
                          {mail.verification_url_preview && (
                            <div className="mt-1">
                              <a
                                href={mail.verification_url_preview}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[#00845A] font-semibold underline"
                              >
                                Open FestPass Verification URL <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          )}
                        </div>
                        <span className="text-slate-400">
                          {new Date(mail.sent_at).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Student Scan History */}
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  Individual Student Scan History
                </h3>
                {data.scanLogs && data.scanLogs.length > 0 ? (
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-500 font-bold">
                        <tr>
                          <th className="px-3 py-2">Result</th>
                          <th className="px-3 py-2">Scan #</th>
                          <th className="px-3 py-2">Staff</th>
                          <th className="px-3 py-2">Timestamp</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.scanLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="px-3 py-2 font-bold">
                              <span
                                className={
                                  log.scan_result === 'SUCCESS'
                                    ? 'text-[#00845A]'
                                    : 'text-red-600'
                                }
                              >
                                {log.scan_result}
                              </span>
                            </td>
                            <td className="px-3 py-2">{log.scan_number || '-'}</td>
                            <td className="px-3 py-2">{log.scanner_username || '-'}</td>
                            <td className="px-3 py-2 text-slate-500">
                              {new Date(log.scanned_at).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">No scans recorded for this student yet.</p>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
