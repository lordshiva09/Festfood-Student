import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Upload,
  X,
  Sparkles,
  UserCheck,
  ShieldCheck,
  QrCode,
  AlertCircle,
  Copy,
  Check,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  UNIVERSITY_COLLEGES,
  DEPARTMENTS,
  COURSES,
  YEARS_OF_STUDY,
  REGISTRATION_TYPES,
  FEST_EVENTS,
} from '../lib/formOptions';
import { FestPassLogoMark } from '../components/FestPassArtwork';

const INITIAL_FORM = {
  firstName: '',
  lastName: '',
  addressLocation: '',
  email: '',
  mobileNumber: '',
  whatsappNumber: '',
  collegeSelect: '',
  collegeOther: '',
  departmentSelect: '',
  departmentOther: '',
  yearOfStudy: '',
  courseSelect: '',
  courseOther: '',
  rollNumber: '',
  registrationType: 'Individual',
  teamName: '',
  events: [],
  otherEventNote: '',
};

export default function RegisterPage() {
  const [form, setForm] = useState(INITIAL_FORM);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submissionResult, setSubmissionResult] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => ({ ...prev, [key]: '' }));
    }
  };

  const toggleEvent = (eventName) => {
    setForm((prev) => {
      const exists = prev.events.includes(eventName);
      const nextEvents = exists
        ? prev.events.filter((e) => e !== eventName)
        : [...prev.events, eventName];
      return { ...prev, events: nextEvents };
    });
    if (fieldErrors.events) {
      setFieldErrors((prev) => ({ ...prev, events: '' }));
    }
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Please upload a JPG, PNG, or WEBP image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Photo file must be 10 MB or smaller.');
      return;
    }

    setError('');
    setPhotoFile(file);
    const reader = new FileReader();
    reader.onload = () => setPhotoPreview(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const clearForm = () => {
    setForm(INITIAL_FORM);
    setPhotoFile(null);
    setPhotoPreview('');
    setError('');
    setFieldErrors({});
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setFieldErrors({});

    const resolvedCollege =
      form.collegeSelect === 'Other' ? form.collegeOther.trim() : form.collegeSelect;
    const resolvedDepartment =
      form.departmentSelect === 'Other' ? form.departmentOther.trim() : form.departmentSelect;
    const resolvedCourse =
      form.courseSelect === 'Other' ? form.courseOther.trim() : form.courseSelect;

    const clientErrors = {};
    if (!form.firstName.trim()) clientErrors.firstName = 'Full Name is required';
    if (!form.lastName.trim()) clientErrors.lastName = 'Last Name is required';
    if (!form.addressLocation.trim()) clientErrors.addressLocation = 'Address / Location is required';
    if (!form.email.trim()) clientErrors.email = 'Email Address is required';
    if (!form.mobileNumber.trim()) clientErrors.mobileNumber = 'Mobile Number is required';
    if (!form.whatsappNumber.trim()) clientErrors.whatsappNumber = 'Whatsapp Number is required';
    if (!resolvedCollege) clientErrors.collegeName = 'University & College Name is required';
    if (!resolvedDepartment) clientErrors.department = 'Department is required';
    if (!form.yearOfStudy) clientErrors.yearOfStudy = 'Current year of Study is required';
    if (!resolvedCourse) clientErrors.course = 'Course is required';
    if (!form.rollNumber.trim()) clientErrors.rollNumber = 'Student Roll Number is required';
    if (!form.registrationType) clientErrors.registrationType = 'Registration Type is required';
    if (form.events.length === 0) clientErrors.events = 'Select at least one event';

    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      setError('Please complete all required fields before submitting.');
      return;
    }

    const fd = new FormData();
    fd.append('firstName', form.firstName.trim());
    fd.append('lastName', form.lastName.trim());
    fd.append('addressLocation', form.addressLocation.trim());
    fd.append('email', form.email.trim());
    fd.append('mobileNumber', form.mobileNumber.trim());
    fd.append('whatsappNumber', form.whatsappNumber.trim());
    fd.append('collegeName', resolvedCollege);
    fd.append('department', resolvedDepartment);
    fd.append('yearOfStudy', form.yearOfStudy);
    fd.append('course', resolvedCourse);
    fd.append('rollNumber', form.rollNumber.trim());
    fd.append('registrationType', form.registrationType);
    if (form.registrationType === 'Team' && form.teamName.trim()) {
      fd.append('teamName', form.teamName.trim());
    }
    fd.append('events', JSON.stringify(form.events));
    if (form.events.includes('Others') && form.otherEventNote.trim()) {
      fd.append('otherEventNote', form.otherEventNote.trim());
    }
    if (photoFile) {
      fd.append('photo', photoFile);
    }

    setSubmitting(true);
    try {
      const result = await api.submitRegistration(fd);
      setSubmissionResult(result);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      if (err.data?.details && Array.isArray(err.data.details)) {
        const mapped = {};
        err.data.details.forEach((d) => {
          if (d.field) mapped[d.field] = d.message;
        });
        setFieldErrors(mapped);
      }
      setError(err.message || 'Unable to submit registration. Please check your entries.');
    } finally {
      setSubmitting(false);
    }
  };

  const copyRegCode = () => {
    if (!submissionResult?.registrationCode) return;
    navigator.clipboard.writeText(submissionResult.registrationCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const inputBase =
    'w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-[#172033] placeholder:text-slate-400 focus:outline-none focus:border-[#00845A] focus:ring-3 focus:ring-[#DDF8EC] transition';

  return (
    <div className="min-h-screen pb-16">
      {/* Hero Banner */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#004D32] via-[#006341] to-[#00845A] text-white">
        <div className="absolute inset-0 opacity-15 pointer-events-none">
          <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-emerald-300 blur-3xl" />
          <div className="absolute -bottom-24 -left-24 w-80 h-80 rounded-full bg-emerald-200 blur-3xl" />
        </div>

        <div className="relative max-w-4xl mx-auto px-4 sm:px-6 py-10 sm:py-12">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-xs text-xs font-semibold text-emerald-100 mb-4">
            <Sparkles className="w-3.5 h-3.5" />
            Dream &middot; Participate &middot; Celebrate
          </div>

          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0 mt-0.5">
              <FestPassLogoMark className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">
                College Fest Registration Form
              </h1>
              <p className="text-sm sm:text-base text-emerald-100/90 mt-2 max-w-2xl">
                Register directly through FestPass. Once verified by the fest coordinator, you will
                receive your official Digital Student ID Card and Food Collection QR Pass by email.
              </p>
            </div>
          </div>

          {/* 3-Step Flow Strip */}
          <div className="mt-7 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl bg-white/10 border border-white/15 px-4 py-3 flex items-center gap-3">
              <UserCheck className="w-5 h-5 text-[#DDF8EC] shrink-0" />
              <div className="text-xs">
                <div className="font-bold text-white">1. Submit Details</div>
                <div className="text-emerald-100/80">Status starts as Pending</div>
              </div>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 px-4 py-3 flex items-center gap-3">
              <ShieldCheck className="w-5 h-5 text-[#DDF8EC] shrink-0" />
              <div className="text-xs">
                <div className="font-bold text-white">2. Admin Verification</div>
                <div className="text-emerald-100/80">Secure email link sent</div>
              </div>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 px-4 py-3 flex items-center gap-3">
              <QrCode className="w-5 h-5 text-[#DDF8EC] shrink-0" />
              <div className="text-xs">
                <div className="font-bold text-white">3. ID &amp; Food QR Pass</div>
                <div className="text-emerald-100/80">Valid for 3 food collections</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 -mt-6 relative z-10">
        {submissionResult ? (
          <div className="bg-white rounded-3xl shadow-xl border border-emerald-100 p-8 sm:p-10 text-center">
            <div className="w-16 h-16 rounded-full bg-[#DDF8EC] text-[#00845A] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold mt-5">
              <Clock className="w-3.5 h-3.5" />
              STATUS: {submissionResult.status}
            </div>

            <h2 className="text-2xl font-extrabold text-[#172033] mt-4">
              Registration Received!
            </h2>
            <p className="text-base text-slate-700 font-medium mt-2 max-w-lg mx-auto">
              {submissionResult.message}
            </p>

            <div className="mt-6 max-w-sm mx-auto rounded-2xl bg-[#F4FAF7] border border-emerald-200 p-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Your Registration ID
              </div>
              <div className="mt-1.5 flex items-center justify-center gap-2">
                <span className="text-2xl font-extrabold font-mono text-[#004D32] tracking-wider">
                  {submissionResult.registrationCode}
                </span>
                <button
                  type="button"
                  onClick={copyRegCode}
                  className="p-1.5 rounded-lg hover:bg-emerald-100 text-[#00845A] cursor-pointer"
                  title="Copy Registration ID"
                >
                  {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="mt-6 rounded-2xl bg-[#DDF8EC]/60 border border-emerald-200/80 p-4 text-left text-sm text-[#004D32]">
              <strong>What happens next?</strong>
              <ul className="mt-1.5 space-y-1 text-xs text-slate-700 list-disc list-inside">
                <li>Your details are currently queued for admin verification.</li>
                <li>
                  No active QR code is issued yet until an administrator approves your registration.
                </li>
                <li>
                  Once approved, an email with a secure <strong>VIEW MY FESTPASS</strong> link will
                  be sent to <strong>{submissionResult.email}</strong>.
                </li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => {
                setSubmissionResult(null);
                clearForm();
              }}
              className="mt-7 inline-flex items-center justify-center px-6 py-3 rounded-xl bg-[#00845A] hover:bg-[#004D32] text-white font-bold text-sm transition cursor-pointer"
            >
              Submit Another Registration
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-3xl shadow-xl border border-emerald-900/10 overflow-hidden"
            noValidate
          >
            <div className="h-2 bg-gradient-to-r from-[#004D32] via-[#00845A] to-emerald-400" />

            <div className="p-6 sm:p-8 space-y-6">
              {error && (
                <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 flex items-start gap-3 text-sm text-red-800">
                  <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Personal Info Section */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label className="block text-sm font-bold text-[#172033] mb-1.5">
                    Full Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.firstName}
                    onChange={(e) => updateField('firstName', e.target.value)}
                    placeholder="Enter first / given name"
                    className={inputBase}
                  />
                  {fieldErrors.firstName && (
                    <p className="text-xs text-red-600 mt-1">{fieldErrors.firstName}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-bold text-[#172033] mb-1.5">
                    Last Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.lastName}
                    onChange={(e) => updateField('lastName', e.target.value)}
                    placeholder="Enter last name"
                    className={inputBase}
                  />
                  {fieldErrors.lastName && (
                    <p className="text-xs text-red-600 mt-1">{fieldErrors.lastName}</p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-[#172033] mb-1.5">
                  Address / Location <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={form.addressLocation}
                  onChange={(e) => updateField('addressLocation', e.target.value)}
                  placeholder="City, town, or full residential address"
                  className={inputBase}
                />
                {fieldErrors.addressLocation && (
                  <p className="text-xs text-red-600 mt-1">{fieldErrors.addressLocation}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-bold text-[#172033] mb-1.5">
                  Email Address <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  placeholder="example@gmail.com (Digital ID will be sent here)"
                  className={inputBase}
                />
                {fieldErrors.email && (
                  <p className="text-xs text-red-600 mt-1">{fieldErrors.email}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label className="block text-sm font-bold text-[#172033] mb-1.5">
                    Mobile Number <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    value={form.mobileNumber}
                    onChange={(e) => updateField('mobileNumber', e.target.value)}
                    placeholder="e.g. 9142605833"
                    className={inputBase}
                  />
                  {fieldErrors.mobileNumber && (
                    <p className="text-xs text-red-600 mt-1">{fieldErrors.mobileNumber}</p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-sm font-bold text-[#172033]">
                      Whatsapp Number <span className="text-red-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => updateField('whatsappNumber', form.mobileNumber)}
                      className="text-xs font-semibold text-[#00845A] hover:underline cursor-pointer"
                    >
                      Same as Mobile
                    </button>
                  </div>
                  <input
                    type="tel"
                    value={form.whatsappNumber}
                    onChange={(e) => updateField('whatsappNumber', e.target.value)}
                    placeholder="e.g. 9142605833"
                    className={inputBase}
                  />
                  {fieldErrors.whatsappNumber && (
                    <p className="text-xs text-red-600 mt-1">{fieldErrors.whatsappNumber}</p>
                  )}
                </div>
              </div>

              {/* University & College Name */}
              <div>
                <label className="block text-sm font-bold text-[#172033] mb-1.5">
                  University &amp; College Name <span className="text-red-500">*</span>
                </label>
                <select
                  value={form.collegeSelect}
                  onChange={(e) => updateField('collegeSelect', e.target.value)}
                  className={inputBase}
                >
                  <option value="">Choose</option>
                  {UNIVERSITY_COLLEGES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                {form.collegeSelect === 'Other' && (
                  <input
                    type="text"
                    value={form.collegeOther}
                    onChange={(e) => updateField('collegeOther', e.target.value)}
                    placeholder="Enter your University & College Name"
                    className={`${inputBase} mt-2.5`}
                  />
                )}
                {fieldErrors.collegeName && (
                  <p className="text-xs text-red-600 mt-1">{fieldErrors.collegeName}</p>
                )}
              </div>

              {/* Department & Course */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label className="block text-sm font-bold text-[#172033] mb-1.5">
                    Department <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={form.departmentSelect}
                    onChange={(e) => updateField('departmentSelect', e.target.value)}
                    className={inputBase}
                  >
                    <option value="">Choose</option>
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  {form.departmentSelect === 'Other' && (
                    <input
                      type="text"
                      value={form.departmentOther}
                      onChange={(e) => updateField('departmentOther', e.target.value)}
                      placeholder="Specify department"
                      className={`${inputBase} mt-2.5`}
                    />
                  )}
                  {fieldErrors.department && (
                    <p className="text-xs text-red-600 mt-1">{fieldErrors.department}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-bold text-[#172033] mb-1.5">
                    Course <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={form.courseSelect}
                    onChange={(e) => updateField('courseSelect', e.target.value)}
                    className={inputBase}
                  >
                    <option value="">Choose</option>
                    {COURSES.map((course) => (
                      <option key={course} value={course}>
                        {course}
                      </option>
                    ))}
                  </select>
                  {form.courseSelect === 'Other' && (
                    <input
                      type="text"
                      value={form.courseOther}
                      onChange={(e) => updateField('courseOther', e.target.value)}
                      placeholder="Specify course (e.g. B.Pharm)"
                      className={`${inputBase} mt-2.5`}
                    />
                  )}
                  {fieldErrors.course && (
                    <p className="text-xs text-red-600 mt-1">{fieldErrors.course}</p>
                  )}
                </div>
              </div>

              {/* Current year of Study */}
              <div>
                <label className="block text-sm font-bold text-[#172033] mb-2">
                  Current year of Study <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {YEARS_OF_STUDY.map((yr) => {
                    const selected = form.yearOfStudy === yr;
                    return (
                      <label
                        key={yr}
                        className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-sm font-semibold cursor-pointer transition ${
                          selected
                            ? 'bg-[#DDF8EC] border-[#00845A] text-[#004D32]'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-300'
                        }`}
                      >
                        <input
                          type="radio"
                          name="yearOfStudy"
                          value={yr}
                          checked={selected}
                          onChange={(e) => updateField('yearOfStudy', e.target.value)}
                          className="accent-[#00845A]"
                        />
                        {yr}
                      </label>
                    );
                  })}
                </div>
                {fieldErrors.yearOfStudy && (
                  <p className="text-xs text-red-600 mt-1">{fieldErrors.yearOfStudy}</p>
                )}
              </div>

              {/* Student Roll Number */}
              <div>
                <label className="block text-sm font-bold text-[#172033] mb-1.5">
                  Student Roll Number <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={form.rollNumber}
                  onChange={(e) => updateField('rollNumber', e.target.value)}
                  placeholder="Enter your college / university roll number"
                  className={inputBase}
                />
                {fieldErrors.rollNumber && (
                  <p className="text-xs text-red-600 mt-1">{fieldErrors.rollNumber}</p>
                )}
              </div>

              {/* Registration Type */}
              <div>
                <label className="block text-sm font-bold text-[#172033] mb-2">
                  Registration Type <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {REGISTRATION_TYPES.map((type) => {
                    const selected = form.registrationType === type;
                    return (
                      <label
                        key={type}
                        className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border text-sm font-semibold cursor-pointer transition ${
                          selected
                            ? 'bg-[#DDF8EC] border-[#00845A] text-[#004D32]'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-300'
                        }`}
                      >
                        <input
                          type="radio"
                          name="registrationType"
                          value={type}
                          checked={selected}
                          onChange={(e) => updateField('registrationType', e.target.value)}
                          className="accent-[#00845A]"
                        />
                        {type}
                      </label>
                    );
                  })}
                </div>
                {form.registrationType === 'Team' && (
                  <input
                    type="text"
                    value={form.teamName}
                    onChange={(e) => updateField('teamName', e.target.value)}
                    placeholder="Enter your Team Name (optional)"
                    className={`${inputBase} mt-3`}
                  />
                )}
              </div>

              {/* Events */}
              <div>
                <label className="block text-sm font-bold text-[#172033] mb-2">
                  Select Event You Want to Participate <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {FEST_EVENTS.map((ev) => {
                    const checked = form.events.includes(ev);
                    return (
                      <label
                        key={ev}
                        className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-sm font-medium cursor-pointer transition ${
                          checked
                            ? 'bg-[#DDF8EC] border-[#00845A] text-[#004D32] font-semibold'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleEvent(ev)}
                          className="accent-[#00845A] w-4 h-4 rounded"
                        />
                        <span>{ev}</span>
                      </label>
                    );
                  })}
                </div>
                {form.events.includes('Others') && (
                  <input
                    type="text"
                    value={form.otherEventNote}
                    onChange={(e) => updateField('otherEventNote', e.target.value)}
                    placeholder="Specify other event name"
                    className={`${inputBase} mt-2.5`}
                  />
                )}
                {fieldErrors.events && (
                  <p className="text-xs text-red-600 mt-1">{fieldErrors.events}</p>
                )}
              </div>

              {/* Upload Photo */}
              <div>
                <label className="block text-sm font-bold text-[#172033] mb-1">
                  Upload Photo
                </label>
                <p className="text-xs text-slate-500 mb-2.5">
                  Upload 1 supported file: image (JPG, PNG, WEBP). Max 10 MB.
                </p>

                {photoPreview ? (
                  <div className="flex items-center gap-4 p-3.5 rounded-2xl border border-emerald-200 bg-[#F4FAF7]">
                    <img
                      src={photoPreview}
                      alt="Uploaded preview"
                      className="w-16 h-16 rounded-xl object-cover border border-emerald-200"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-[#172033] truncate">
                        {photoFile?.name}
                      </div>
                      <div className="text-xs text-slate-500">
                        {photoFile ? `${(photoFile.size / 1024 / 1024).toFixed(2)} MB` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoFile(null);
                        setPhotoPreview('');
                      }}
                      className="p-2 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      title="Remove photo"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-emerald-200 hover:border-[#00845A] bg-[#F4FAF7]/60 px-6 py-6 cursor-pointer transition">
                    <div className="w-10 h-10 rounded-full bg-[#DDF8EC] text-[#00845A] flex items-center justify-center mb-2">
                      <Upload className="w-5 h-5" />
                    </div>
                    <span className="text-sm font-semibold text-[#004D32]">
                      Add File (Student Photo)
                    </span>
                    <span className="text-xs text-slate-500 mt-0.5">
                      PNG, JPG or WEBP up to 10 MB
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handlePhotoChange}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {/* Submit / Clear Actions */}
              <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-[#00845A] hover:bg-[#004D32] disabled:opacity-60 text-white font-bold text-sm shadow-lg shadow-emerald-900/15 transition cursor-pointer"
                >
                  {submitting ? 'Submitting Registration...' : 'Submit Registration'}
                </button>

                <button
                  type="button"
                  onClick={clearForm}
                  className="text-sm font-semibold text-slate-500 hover:text-[#004D32] px-3 py-2 cursor-pointer"
                >
                  Clear form
                </button>
              </div>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
