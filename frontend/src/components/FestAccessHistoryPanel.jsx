import React, { useCallback, useEffect, useState } from 'react';
import {
  Search,
  Download,
  FileSpreadsheet,
  ShieldCheck,
  Clock,
  AlertOctagon,
  XCircle,
  RefreshCw,
} from 'lucide-react';
import { api } from '../lib/api';

const RESULT_FILTERS = ['ALL', 'ACCESS_GRANTED', 'ALREADY_ACCESSED', 'INVALID'];

export default function FestAccessHistoryPanel() {
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({
    total_granted: 0,
    total_already_accessed: 0,
    total_invalid: 0,
    total_pending_access: 0,
  });
  const [loading, setLoading] = useState(true);

  const [resultFilter, setResultFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const loadAccessLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAdminFestAccessLogs({
        result: resultFilter,
        search,
        dateFrom,
        dateTo,
        limit: 150,
      });
      setItems(res.items || []);
      if (res.summary) setSummary(res.summary);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [resultFilter, search, dateFrom, dateTo]);

  useEffect(() => {
    loadAccessLogs();
  }, [loadAccessLogs]);

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-[#0F172A] text-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-amber-200 text-xs font-bold">
            <ShieldCheck className="w-4 h-4" />
            1 Fest Access Granted
          </div>
          <div className="text-2xl font-extrabold mt-2">{summary.total_granted}</div>
        </div>

        <div className="rounded-2xl bg-white border border-indigo-100 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-indigo-700 text-xs font-bold">
            <Clock className="w-4 h-4" />
            Approved (Awaiting Entry)
          </div>
          <div className="text-2xl font-extrabold text-[#0F172A] mt-2">
            {summary.total_pending_access}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-amber-200 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-amber-700 text-xs font-bold">
            <AlertOctagon className="w-4 h-4" />
            Already Accessed Attempts
          </div>
          <div className="text-2xl font-extrabold text-amber-900 mt-2">
            {summary.total_already_accessed}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-red-100 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-red-600 text-xs font-bold">
            <XCircle className="w-4 h-4" />
            Invalid QR Attempts
          </div>
          <div className="text-2xl font-extrabold text-red-900 mt-2">
            {summary.total_invalid}
          </div>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-white rounded-3xl border border-emerald-900/10 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-[#172033]">
                Fest Access QR History
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                All student QR gate scans and granted <strong>1 Fest Access</strong> records with
                exact date and time.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={loadAccessLogs}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh
              </button>
              <button
                type="button"
                onClick={() =>
                  api.downloadFestAccessReport(
                    { result: resultFilter, search, dateFrom, dateTo },
                    'csv'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#DDF8EC] hover:bg-emerald-200 text-[#004D32] text-xs font-extrabold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  api.downloadFestAccessReport(
                    { result: resultFilter, search, dateFrom, dateTo },
                    'xlsx'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#00845A] hover:bg-[#004D32] text-white text-xs font-extrabold cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Export Excel (.xlsx)
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {RESULT_FILTERS.map((resType) => (
              <button
                key={resType}
                type="button"
                onClick={() => setResultFilter(resType)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                  resultFilter === resType
                    ? 'bg-[#0F172A] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-indigo-50'
                }`}
              >
                {resType === 'ACCESS_GRANTED'
                  ? '1 ACCESS GRANTED'
                  : resType === 'ALREADY_ACCESSED'
                  ? 'ALREADY ACCESSED'
                  : resType}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by Reg ID, student name, or college..."
                className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-xs"
              />
            </div>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
              title="From Date"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
              title="To Date"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Loading Fest Access QR History...
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No Fest Access QR scan records yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F4FAF7] text-slate-500 font-bold uppercase tracking-wider">
                <tr>
                  <th className="px-3 py-3">Date</th>
                  <th className="px-3 py-3">Time</th>
                  <th className="px-3 py-3">Reg ID</th>
                  <th className="px-3 py-3">Student</th>
                  <th className="px-3 py-3">Course &amp; College</th>
                  <th className="px-3 py-3">Access Status</th>
                  <th className="px-3 py-3">Scanner Staff</th>
                  <th className="px-3 py-3">Device</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((row) => {
                  const dt = new Date(row.accessed_at);
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/60">
                      <td className="px-3 py-3 whitespace-nowrap font-semibold text-[#172033]">
                        {dt.toLocaleDateString()}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap font-mono text-slate-600">
                        {dt.toLocaleTimeString()}
                      </td>
                      <td className="px-3 py-3 font-mono font-bold text-[#0F172A]">
                        {row.registration_code || '—'}
                      </td>
                      <td className="px-3 py-3 font-bold text-[#172033]">
                        {row.student_name || 'Unregistered QR'}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-semibold">{row.course || '—'}</div>
                        <div className="text-[11px] text-slate-500 max-w-[180px] truncate">
                          {row.college_name || ''}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-extrabold whitespace-nowrap ${
                            row.access_result === 'ACCESS_GRANTED'
                              ? 'bg-[#DDF8EC] text-[#004D32]'
                              : row.access_result === 'ALREADY_ACCESSED'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-red-100 text-red-700'
                          }`}
                        >
                          {row.access_result === 'ACCESS_GRANTED'
                            ? '1 ACCESS GRANTED'
                            : row.access_result === 'ALREADY_ACCESSED'
                            ? 'ALREADY ACCESSED'
                            : 'INVALID'}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-semibold">{row.scanner_username || '—'}</div>
                        <div className="text-[11px] text-slate-400">{row.counter_name || ''}</div>
                      </td>
                      <td
                        className="px-3 py-3 max-w-[140px] truncate text-slate-500"
                        title={row.device_info || ''}
                      >
                        {row.device_info || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
