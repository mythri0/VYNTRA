import React, { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Activity,
  Wrench,
  MousePointerClick,
  Globe,
  Mail,
  FileText,
  Server,
  Download,
  Search,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Trash2,
} from 'lucide-react';
import { AuthService, VyntraUser, ActiveSessionInfo } from '../services/authService';

export type AdminTab =
  | 'overview'
  | 'users'
  | 'activity'
  | 'tools'
  | 'engagement'
  | 'traffic'
  | 'leads'
  | 'reports'
  | 'system';

type DateRangeKey = 'today' | '7d' | '30d' | 'custom';

interface AdminDashboardViewProps {
  currentUser: VyntraUser;
  onExitAdmin: () => void;
}

const TABS: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'users', label: 'User Management', icon: Users },
  { id: 'activity', label: 'User Activity', icon: Activity },
  { id: 'tools', label: 'Tool Analytics', icon: Wrench },
  { id: 'engagement', label: 'Engagement', icon: MousePointerClick },
  { id: 'traffic', label: 'Traffic Analytics', icon: Globe },
  { id: 'leads', label: 'Contact Leads', icon: Mail },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'system', label: 'System Monitoring', icon: Server },
];

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({ currentUser, onExitAdmin }) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [dateRange, setDateRange] = useState<DateRangeKey>('7d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [users, setUsers] = useState<VyntraUser[]>([]);
  const [sessions, setSessions] = useState<ActiveSessionInfo[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [analyticsData, setAnalyticsData] = useState<{
    sheets: { configured: boolean; events: any[]; error?: string };
    contactLeads: any[];
    serviceRequests: any[];
    system: any;
  } | null>(null);

  const fetchAllAdminData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [uRes, sRes, lRes, aRes] = await Promise.all([
        AuthService.authenticatedFetch('/api/admin/users'),
        AuthService.authenticatedFetch('/api/admin/sessions'),
        AuthService.authenticatedFetch('/api/admin/audit-logs?limit=100'),
        AuthService.authenticatedFetch(`/api/admin/analytics?range=${dateRange}`),
      ]);

      if (!uRes.ok || !sRes.ok || !lRes.ok || !aRes.ok) {
        throw new Error('Unauthorized or failed to fetch admin telemetry from backend.');
      }

      const [uJson, sJson, lJson, aJson] = await Promise.all([
        uRes.json(),
        sRes.json(),
        lRes.json(),
        aRes.json(),
      ]);

      setUsers(uJson.users || []);
      setSessions(sJson.sessions || []);
      setAuditLogs(lJson.logs || []);
      setAnalyticsData(aJson);
    } catch (err: any) {
      setError(err?.message || 'Failed to load Admin Analytics Dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllAdminData();
  }, [dateRange]);

  useEffect(() => {
    setPage(1);
  }, [activeTab, searchQuery, dateRange]);

  // Filter events by date range
  const filteredEvents = useMemo(() => {
    const events = analyticsData?.sheets?.events || [];
    const now = Date.now();
    const cutoff =
      dateRange === 'today'
        ? now - 24 * 60 * 60 * 1000
        : dateRange === '7d'
        ? now - 7 * 24 * 60 * 60 * 1000
        : dateRange === '30d'
        ? now - 30 * 24 * 60 * 60 * 1000
        : 0;

    return events.filter((ev: any) => {
      const ts = ev.timestamp ? new Date(ev.timestamp).getTime() : now;
      if (dateRange === 'custom') {
        if (customStart && ts < new Date(customStart).getTime()) return false;
        if (customEnd && ts > new Date(customEnd).getTime() + 86400000) return false;
        return true;
      }
      return ts >= cutoff;
    });
  }, [analyticsData, dateRange, customStart, customEnd]);

  // Export current table/data as CSV
  const exportCsv = (filename: string, rows: Record<string, any>[]) => {
    if (!rows.length) return;
    const headers = Object.keys(rows[0]);
    const csv = [
      headers.join(','),
      ...rows.map((r) =>
        headers.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(',')
      ),
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRevokeSession = async (sessionId: string) => {
    const res = await AuthService.authenticatedFetch(`/api/admin/sessions/${sessionId}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setSessions((prev) => prev.filter((s) => s.sessionId !== sessionId));
    }
  };

  // Real computed metrics (never hardcoded)
  const toolEvents = filteredEvents.filter((e: any) => e.event === 'tool_use');
  const calcCount = toolEvents.filter((e: any) => String(e.tool || e.page || '').toLowerCase().includes('calc')).length;
  const vsmCount = toolEvents.filter((e: any) => String(e.tool || e.page || '').toLowerCase().includes('vsm')).length;
  const simCount = toolEvents.filter((e: any) => String(e.tool || e.page || '').toLowerCase().includes('sim')).length;
  const pageViews = filteredEvents.filter((e: any) => e.event === 'page_view');
  const ctaClicks = filteredEvents.filter((e: any) => e.event === 'cta_click' || e.event === 'nav_click');

  const allLeads = [
    ...(analyticsData?.contactLeads || []).map((l) => ({ ...l, type: 'Contact/Workshop' })),
    ...(analyticsData?.serviceRequests || []).map((r) => ({ ...r, type: 'Service Intake' })),
  ];

  // Generic table renderer with search, sort, pagination, and CSV export
  const renderDataTable = (title: string, rows: Record<string, any>[], csvName: string) => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q))
      : rows;

    const sorted = [...filtered].sort((a, b) => {
      const aVal = String(Object.values(a)[0] ?? '');
      const bVal = String(Object.values(b)[0] ?? '');
      return sortAsc ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
    });

    const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
    const paged = sorted.slice((page - 1) * pageSize, page * pageSize);
    const cols = rows.length > 0 ? Object.keys(rows[0]).slice(0, 6) : [];

    return (
      <div className="bg-white rounded-2xl border border-[#E5EAF1] shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#E5EAF1] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#0F172A]">{title}</h3>
            <p className="text-xs text-slate-500">{filtered.length} record(s) found</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSortAsc(!sortAsc)}
              className="px-3 py-1.5 rounded-lg border border-[#E5EAF1] text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              <span>Sort</span>
            </button>
            <button
              onClick={() => exportCsv(csvName, sorted)}
              disabled={sorted.length === 0}
              className="px-3 py-1.5 rounded-lg bg-[#155EEF] hover:bg-[#1047BF] disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {paged.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No records available for the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-[#E5EAF1] text-slate-600 font-mono uppercase text-[10px]">
                  {cols.map((c) => (
                    <th key={c} className="px-4 py-3 font-bold whitespace-nowrap">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paged.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    {cols.map((c) => (
                      <td key={c} className="px-4 py-3 text-slate-700 max-w-[240px] truncate">
                        {typeof row[c] === 'object' ? JSON.stringify(row[c]) : String(row[c] ?? '—')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="px-4 py-3 border-t border-[#E5EAF1] bg-slate-50/60 flex items-center justify-between text-xs text-slate-600">
          <span>Page {page} of {totalPages}</span>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="p-1.5 rounded-lg border border-[#E5EAF1] bg-white disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="p-1.5 rounded-lg border border-[#E5EAF1] bg-white disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="w-full lg:w-64 bg-[#0F172A] text-white flex flex-col shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800">
        <div className="p-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#155EEF] flex items-center justify-center">
              <ShieldCheck className="w-4 h-4 text-white" />
            </div>
            <div>
              <div className="text-xs font-extrabold tracking-wide">VYNTRA ADMIN</div>
              <div className="text-[10px] font-mono text-cyan-400">Analytics &amp; Governance</div>
            </div>
          </div>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#155EEF] text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-auto p-4 border-t border-slate-800 hidden lg:block">
          <div className="text-xs font-bold text-white truncate">{currentUser.name}</div>
          <div className="text-[10px] font-mono text-slate-400 truncate mb-3">{currentUser.email}</div>
          <button
            onClick={onExitAdmin}
            className="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Back to VYNTRA Site</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-4 sm:p-6 lg:p-8 space-y-6 overflow-x-hidden">
        {/* Top Controls Bar */}
        <div className="bg-white rounded-2xl border border-[#E5EAF1] p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['today', '7d', '30d', 'custom'] as DateRangeKey[]).map((r) => (
              <button
                key={r}
                onClick={() => setDateRange(r)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  dateRange === r
                    ? 'bg-[#155EEF] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {r === 'today' ? 'Today' : r === '7d' ? '7 Days' : r === '30d' ? '30 Days' : 'Custom'}
              </button>
            ))}
            {dateRange === 'custom' && (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="px-2 py-1 text-xs border border-[#E5EAF1] rounded-lg"
                />
                <span className="text-xs text-slate-400">to</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="px-2 py-1 text-xs border border-[#E5EAF1] rounded-lg"
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search records..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#E5EAF1] rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#155EEF]"
              />
            </div>
            <button
              onClick={fetchAllAdminData}
              className="p-2 rounded-lg border border-[#E5EAF1] hover:bg-slate-50 text-slate-700 cursor-pointer"
              title="Refresh Data"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Error State */}
        {error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Loading State */}
        {loading && !analyticsData ? (
          <div className="bg-white rounded-2xl border border-[#E5EAF1] p-12 text-center text-xs text-slate-500 font-mono">
            Loading live enterprise telemetry...
          </div>
        ) : (
          <>
            {activeTab === 'overview' && (() => {
              // Real-data chart calculations
              const pieSlices = [
                { label: 'Page Views', value: pageViews.length, color: '#155EEF' },
                { label: 'Tool Runs', value: toolEvents.length, color: '#16C7E8' },
                { label: 'CTA & Nav Clicks', value: ctaClicks.length, color: '#6366F1' },
                { label: 'Leads & Intake', value: allLeads.length, color: '#10B981' },
              ];
              const pieTotal = pieSlices.reduce((sum, s) => sum + s.value, 0);
              let cumulativePct = 0;
              const conicStops = pieTotal > 0
                ? pieSlices
                    .map((s) => {
                      const start = cumulativePct;
                      const pct = (s.value / pieTotal) * 100;
                      cumulativePct += pct;
                      return `${s.color} ${start.toFixed(1)}% ${cumulativePct.toFixed(1)}%`;
                    })
                    .join(', ')
                : '#E2E8F0 0% 100%';

              const toolBars = [
                { label: 'Lean Sigma Calc', value: calcCount, color: 'bg-[#155EEF]' },
                { label: 'Value Stream Map', value: vsmCount, color: 'bg-[#16C7E8]' },
                { label: 'Discrete-Event Sim', value: simCount, color: 'bg-indigo-600' },
              ];
              const maxTool = Math.max(1, ...toolBars.map((b) => b.value));

              // Group events (or audit logs if no sheet events) by day
              const dayMap = new Map<string, number>();
              const sourceItems = filteredEvents.length > 0 ? filteredEvents : auditLogs;
              for (const item of sourceItems) {
                const rawTs = item.timestamp || item.created_at;
                const day = rawTs ? new Date(rawTs).toISOString().slice(5, 10) : 'Today';
                dayMap.set(day, (dayMap.get(day) || 0) + 1);
              }
              const dailySeries = Array.from(dayMap.entries()).slice(-7);
              const maxDay = Math.max(1, ...dailySeries.map(([, v]) => v));

              return (
                <div className="space-y-6">
                  {/* KPI Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                    <div className="bg-white p-5 rounded-2xl border border-[#E5EAF1]">
                      <div className="text-[11px] font-mono uppercase text-slate-500">Registered Users</div>
                      <div className="text-2xl font-extrabold text-[#0F172A] mt-1">{users.length}</div>
                    </div>
                    <div className="bg-white p-5 rounded-2xl border border-[#E5EAF1]">
                      <div className="text-[11px] font-mono uppercase text-slate-500">Active Sessions</div>
                      <div className="text-2xl font-extrabold text-[#155EEF] mt-1">{sessions.length}</div>
                    </div>
                    <div className="bg-white p-5 rounded-2xl border border-[#E5EAF1]">
                      <div className="text-[11px] font-mono uppercase text-slate-500">Tracked Events ({dateRange})</div>
                      <div className="text-2xl font-extrabold text-[#0F172A] mt-1">{filteredEvents.length}</div>
                    </div>
                    <div className="bg-white p-5 rounded-2xl border border-[#E5EAF1]">
                      <div className="text-[11px] font-mono uppercase text-slate-500">Contact &amp; Service Leads</div>
                      <div className="text-2xl font-extrabold text-emerald-600 mt-1">{allLeads.length}</div>
                    </div>
                  </div>

                  {/* Charts Row: Pie Chart + Tool Bar Chart + Daily Activity Chart */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                    {/* 1. Pie / Donut Chart */}
                    <div className="bg-white p-5 rounded-2xl border border-[#E5EAF1] flex flex-col justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-[#0F172A]">Event Distribution (Pie)</h3>
                        <p className="text-xs text-slate-500">Breakdown by telemetry category</p>
                      </div>
                      <div className="my-5 flex items-center justify-center gap-6">
                        <div
                          className="w-32 h-32 rounded-full relative shrink-0 flex items-center justify-center"
                          style={{ background: `conic-gradient(${conicStops})` }}
                        >
                          <div className="w-20 h-20 rounded-full bg-white flex flex-col items-center justify-center shadow-2xs">
                            <span className="text-base font-extrabold text-[#0F172A]">{pieTotal}</span>
                            <span className="text-[9px] font-mono text-slate-400 uppercase">Total</span>
                          </div>
                        </div>
                        <div className="space-y-2 text-xs">
                          {pieSlices.map((s) => (
                            <div key={s.label} className="flex items-center gap-2">
                              <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: s.color }} />
                              <span className="text-slate-600">{s.label}:</span>
                              <span className="font-bold text-[#0F172A]">{s.value}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* 2. Tool Usage Horizontal Bar Chart */}
                    <div className="bg-white p-5 rounded-2xl border border-[#E5EAF1] flex flex-col justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-[#0F172A]">Tool Usage Breakdown</h3>
                        <p className="text-xs text-slate-500">Runs across VYNTRA diagnostic tools</p>
                      </div>
                      <div className="my-5 space-y-4">
                        {toolBars.map((b) => (
                          <div key={b.label} className="space-y-1">
                            <div className="flex justify-between text-xs">
                              <span className="font-semibold text-slate-700">{b.label}</span>
                              <span className="font-mono font-bold text-[#0F172A]">{b.value}</span>
                            </div>
                            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${b.color}`}
                                style={{ width: `${Math.round((b.value / maxTool) * 100)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* 3. Daily Activity Column Chart */}
                    <div className="bg-white p-5 rounded-2xl border border-[#E5EAF1] flex flex-col justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-[#0F172A]">Daily Activity Trend</h3>
                        <p className="text-xs text-slate-500">
                          {filteredEvents.length > 0 ? 'Tracked events by date' : 'Audit events by date'}
                        </p>
                      </div>
                      {dailySeries.length === 0 ? (
                        <div className="my-8 text-center text-xs text-slate-400">No activity recorded yet.</div>
                      ) : (
                        <div className="my-4 h-36 flex items-end justify-between gap-2 pt-4">
                          {dailySeries.map(([day, count]) => (
                            <div key={day} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                              <span className="text-[10px] font-mono font-bold text-slate-700">{count}</span>
                              <div
                                className="w-full max-w-[32px] bg-[#155EEF] rounded-t-md transition-all duration-500"
                                style={{ height: `${Math.max(8, Math.round((count / maxDay) * 100))}%` }}
                              />
                              <span className="text-[10px] font-mono text-slate-500 truncate">{day}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {renderDataTable('Recent Security & Auth Audit Logs', auditLogs, 'vyntra-audit-logs')}
                </div>
              );
            })()}

            {activeTab === 'users' && renderDataTable('Registered Users', users, 'vyntra-users')}

            {activeTab === 'activity' && (
              <div className="space-y-4">
                {renderDataTable('Active User Sessions', sessions, 'vyntra-sessions')}
                {sessions.length > 0 && (
                  <div className="bg-white rounded-2xl border border-[#E5EAF1] p-4 space-y-2">
                    <div className="text-xs font-bold text-[#0F172A]">Quick Session Revocation</div>
                    <div className="flex flex-wrap gap-2">
                      {sessions.map((s) => (
                        <button
                          key={s.sessionId}
                          onClick={() => handleRevokeSession(s.sessionId)}
                          className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Revoke {s.email} ({s.device})</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'tools' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-white p-5 rounded-2xl border border-[#E5EAF1]">
                    <div className="text-[11px] font-mono uppercase text-slate-500">Lean Sigma Calculator</div>
                    <div className="text-2xl font-extrabold text-[#0F172A] mt-1">{calcCount} runs</div>
                  </div>
                  <div className="bg-white p-5 rounded-2xl border border-[#E5EAF1]">
                    <div className="text-[11px] font-mono uppercase text-slate-500">Value Stream Mapping</div>
                    <div className="text-2xl font-extrabold text-[#155EEF] mt-1">{vsmCount} runs</div>
                  </div>
                  <div className="bg-white p-5 rounded-2xl border border-[#E5EAF1]">
                    <div className="text-[11px] font-mono uppercase text-slate-500">Discrete-Event Simulator</div>
                    <div className="text-2xl font-extrabold text-indigo-600 mt-1">{simCount} runs</div>
                  </div>
                </div>
                {renderDataTable('Tool Usage Events', toolEvents, 'vyntra-tool-analytics')}
              </div>
            )}

            {activeTab === 'engagement' && renderDataTable('CTA & Navigation Engagement Events', ctaClicks, 'vyntra-engagement')}

            {activeTab === 'traffic' && renderDataTable('Page View & Traffic Events', pageViews, 'vyntra-traffic')}

            {activeTab === 'leads' && renderDataTable('Contact & Service Intake Leads', allLeads, 'vyntra-leads')}

            {activeTab === 'reports' && (
              <div className="bg-white rounded-2xl border border-[#E5EAF1] p-6 space-y-4">
                <h3 className="text-sm font-bold text-[#0F172A]">Executive Analytics &amp; Compliance Exports</h3>
                <p className="text-xs text-slate-600">
                  Export real-time snapshots of users, active sessions, audit logs, and leads as CSV.
                </p>
                <div className="flex flex-wrap gap-3">
                  <button
                    onClick={() => exportCsv('vyntra-users-report', users)}
                    className="px-4 py-2 rounded-xl bg-[#155EEF] text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Export Users CSV</span>
                  </button>
                  <button
                    onClick={() => exportCsv('vyntra-audit-report', auditLogs)}
                    className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Export Audit Logs CSV</span>
                  </button>
                  <button
                    onClick={() => exportCsv('vyntra-leads-report', allLeads)}
                    className="px-4 py-2 rounded-xl border border-[#E5EAF1] bg-white text-slate-800 text-xs font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Export Leads CSV</span>
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'system' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-white p-5 rounded-2xl border border-[#E5EAF1]">
                  <div className="text-[11px] font-mono uppercase text-slate-500">Session Store</div>
                  <div className="text-sm font-bold text-[#0F172A] mt-1">
                    {analyticsData?.system?.sessionStore?.mode || 'unknown'} ({analyticsData?.system?.sessionStore?.status || 'unknown'})
                  </div>
                </div>
                <div className="bg-white p-5 rounded-2xl border border-[#E5EAF1]">
                  <div className="text-[11px] font-mono uppercase text-slate-500">Supabase Database</div>
                  <div className="text-sm font-bold text-[#0F172A] mt-1">
                    {analyticsData?.system?.supabaseConfigured ? 'Connected' : 'In-Memory Fallback'}
                  </div>
                </div>
                <div className="bg-white p-5 rounded-2xl border border-[#E5EAF1]">
                  <div className="text-[11px] font-mono uppercase text-slate-500">Google Apps Script</div>
                  <div className="text-sm font-bold text-[#0F172A] mt-1">
                    {analyticsData?.sheets?.configured ? 'Configured' : 'Not Configured'}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
};
