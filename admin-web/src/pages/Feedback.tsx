// admin-web/src/pages/Feedback.tsx
// Results of the in-app "Review the app" questionnaire (testing phase): scores, charts, comments and every response.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceLine, Cell,
} from 'recharts';
import { Download, RefreshCw, Star, Trash2, X } from 'lucide-react';
import { deleteFeedbackResponse, downloadFeedbackCsv, getFeedbackResponses, getFeedbackSummary } from '../api/feedback';
import type { FeedbackResponse, FeedbackSummary, Role } from '../types/feedback';

const PRIMARY = 'var(--t-5c2c16)';
const SECONDARY = 'var(--t-c37800)';
const TERTIARY = 'var(--t-804022)';
const BORDER = 'var(--t-d6bb83)';
const GRID = 'var(--t-eadec9)';
const GOOD = '#22A55B';
const WARN = '#F0A81C';
const BAD = '#E0483E';
const NEUTRAL = '#C9BFA9';

type Tab = 'overview' | 'usability' | 'functionality' | 'checklist' | 'study' | 'comments' | 'responses';
const TABS: { key: Tab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'usability', label: 'Usability (SUS)' },
  { key: 'functionality', label: 'Functionality' },
  { key: 'checklist', label: 'Feature checklist' },
  { key: 'study', label: 'Study questions' },
  { key: 'comments', label: 'Comments' },
  { key: 'responses', label: 'Responses' },
];

const tooltipStyle: React.CSSProperties = {
  backgroundColor: '#FFFFFF', border: `1px solid ${BORDER}`, borderRadius: 8, color: PRIMARY, fontWeight: 600, fontSize: 13, padding: '8px 12px',
};

const fmt = (v: number | null | undefined, d = 1) => (v === null || v === undefined ? '—' : v.toFixed(d));
const roleLabel = (r: string) => (r === 'teacher' ? 'Teacher' : 'Student');
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export default function Feedback() {
  const [role, setRole] = useState<Role | ''>('');
  const [tab, setTab] = useState<Tab>('overview');
  const [summary, setSummary] = useState<FeedbackSummary | null>(null);
  const [rows, setRows] = useState<FeedbackResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [open, setOpen] = useState<FeedbackResponse | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [s, r] = await Promise.all([getFeedbackSummary(role), getFeedbackResponses(role)]);
      setSummary(s);
      setRows(r);
    } catch {
      setError('Could not load the feedback. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => { load(); }, [load]);

  async function exportCsv() {
    setExporting(true);
    try { await downloadFeedbackCsv(role); } catch { setError('Could not download the CSV file.'); } finally { setExporting(false); }
  }

  const rr = summary?.response_rate;

  return (
    <div style={{ padding: 32, maxWidth: 1280, margin: '0 auto', fontFamily: 'Inter, sans-serif' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 28, color: PRIMARY, fontWeight: 800 }}>App Feedback</h1>
          <p style={{ margin: '4px 0 0', fontSize: 14, color: TERTIARY }}>
            Answers from the in-app review: rating, usability scale (SUS), functionality scale, feature checklist and comments.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select value={role} onChange={(e) => setRole(e.target.value as Role | '')} aria-label="Show responses from" style={selectStyle}>
            <option value="">Everyone</option>
            <option value="student">Students only</option>
            <option value="teacher">Teachers only</option>
          </select>
          <button className="action-btn-secondary" onClick={load} style={btn}><RefreshCw size={15} /> Refresh</button>
          <button className="action-btn-primary" onClick={exportCsv} disabled={exporting || !summary?.total} style={btn}>
            <Download size={15} /> {exporting ? 'Preparing…' : 'Download CSV'}
          </button>
        </div>
      </div>

      {error && <div style={errBox}>{error}</div>}
      {loading && !summary && <p style={{ color: TERTIARY, fontWeight: 600 }}>Loading feedback…</p>}

      {summary && summary.total === 0 && !loading && (
        <div style={emptyBox}>
          <h3 style={{ margin: '0 0 6px', color: PRIMARY }}>No reviews yet</h3>
          <p style={{ margin: 0, color: TERTIARY, fontSize: 14 }}>
            Testers can open <strong>Review the app</strong> from Profile (students) or Settings (teachers), or answer it before they sign out. Their answers will show up here.
          </p>
        </div>
      )}

      {summary && summary.total > 0 && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 14, marginBottom: 22 }}>
            <Kpi label="Responses" value={summary.total}
              hint={rr ? `Students ${rr.student.responded}/${rr.student.total} · Teachers ${rr.teacher.responded}/${rr.teacher.total}` : undefined} />
            <Kpi label="SUS score (0–100)" value={fmt(summary.sus.mean)} hint={summary.sus.label || undefined}
              tone={summary.sus.mean === null ? undefined : summary.sus.mean >= 68 ? GOOD : summary.sus.mean >= 51 ? WARN : BAD} />
            <Kpi label="Functionality (1–5)" value={fmt(summary.functionality.mean, 2)} />
            <Kpi label="Overall rating" value={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>{fmt(summary.rating.mean, 2)} <Star size={18} fill="#F5B921" color="#F5B921" /></span>} />
            <Kpi label="Would recommend (NPS)" value={summary.recommend.nps === null ? '—' : summary.recommend.nps} hint={`Average ${fmt(summary.recommend.mean)} of 10`} />
          </div>

          <div style={{ display: 'flex', gap: 6, borderBottom: `1px solid ${BORDER}`, marginBottom: 22, overflowX: 'auto' }}>
            {TABS.map((t) => (
              <button key={t.key} onClick={() => setTab(t.key)} style={{
                padding: '10px 16px', border: 'none', background: 'none', cursor: 'pointer', fontSize: 14, whiteSpace: 'nowrap',
                borderBottom: tab === t.key ? `3px solid ${PRIMARY}` : '3px solid transparent',
                fontWeight: tab === t.key ? 800 : 500, color: tab === t.key ? PRIMARY : TERTIARY,
              }}>{t.label}</button>
            ))}
          </div>

          {tab === 'overview' && <Overview s={summary} />}
          {tab === 'usability' && <Usability s={summary} />}
          {tab === 'functionality' && <Functionality s={summary} />}
          {tab === 'checklist' && <Checklist s={summary} role={role} />}
          {tab === 'study' && <Study s={summary} role={role} />}
          {tab === 'comments' && <Comments rows={rows} onOpen={setOpen} />}
          {tab === 'responses' && <Responses rows={rows} onOpen={setOpen} />}
        </>
      )}

      {open && summary && (
        <Detail r={open} s={summary} onClose={() => setOpen(null)}
          onDelete={async () => { await deleteFeedbackResponse(open.id); setOpen(null); await load(); }} />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ tabs
function Overview({ s }: { s: FeedbackSummary }) {
  const ratings = Object.entries(s.rating.distribution).map(([k, v]) => ({ stars: `${k} ★`, count: v }));
  const byRole = (['student', 'teacher'] as Role[]).map((r) => ({ name: roleLabel(r) + 's', score: s.sus.by_role[r] ?? 0 })).filter((x) => x.score > 0);
  return (
    <>
      <Note>
        SUS is scored 0 to 100. A score of about 68 is the usual average, 80 and above is excellent, and under 51 is poor.
        The functionality scale is the average of the 12 statements (1 to 5).
        {s.sus.min !== null ? ` Lowest SUS: ${fmt(s.sus.min)}, highest: ${fmt(s.sus.max)}.` : ''}
      </Note>
      <div style={grid2}>
        <Card title="SUS score of each tester (how many testers per range)">
          <Chart h={260}>
            <BarChart data={s.sus.distribution} margin={{ left: -10 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID} />
              <XAxis dataKey="range" interval={0} tick={{ fontSize: 11, fill: PRIMARY }} />
              <YAxis allowDecimals={false} stroke={TERTIARY} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => [v, 'Testers']} />
              <Bar isAnimationActive={false} dataKey="count" radius={[4, 4, 0, 0]}>
                {s.sus.distribution.map((_d, i) => <Cell key={i} fill={i >= 7 ? GOOD : i >= 5 ? WARN : BAD} />)}
              </Bar>
            </BarChart>
          </Chart>
        </Card>
        <Card title="Overall star rating">
          <Chart h={260}>
            <BarChart data={ratings} margin={{ left: -10 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID} />
              <XAxis dataKey="stars" tick={{ fontSize: 12, fill: PRIMARY }} />
              <YAxis allowDecimals={false} stroke={TERTIARY} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => [v, 'Testers']} />
              <Bar isAnimationActive={false} dataKey="count" fill={SECONDARY} radius={[4, 4, 0, 0]} />
            </BarChart>
          </Chart>
        </Card>
        {byRole.length > 0 && (
          <Card title="Average SUS score by role (line = 68 average)">
            <Chart h={220}>
              <BarChart data={byRole} margin={{ left: -10 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: PRIMARY }} />
                <YAxis domain={[0, 100]} stroke={TERTIARY} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => [Number(v).toFixed(1), 'SUS']} />
                <ReferenceLine y={68} stroke={BAD} strokeDasharray="4 4" />
                <Bar isAnimationActive={false} dataKey="score" fill={PRIMARY} radius={[4, 4, 0, 0]} />
              </BarChart>
            </Chart>
          </Card>
        )}
        <Card title="Phones used for testing">
          {s.devices.length === 0 ? <Empty /> : (
            <table style={tableStyle}>
              <thead><tr><Th>Phone</Th><Th style={{ width: 80 }}>Testers</Th></tr></thead>
              <tbody>{s.devices.map((d) => <tr key={d.name}><Td>{d.name}</Td><Td>{d.count}</Td></tr>)}</tbody>
            </table>
          )}
          {s.android.length > 0 && (
            <p style={{ fontSize: 12, color: TERTIARY, margin: '10px 0 0' }}>
              Android versions: {s.android.map((a) => `${a.name} (${a.count})`).join(', ')}
            </p>
          )}
        </Card>
      </div>
    </>
  );
}

function Usability({ s }: { s: FeedbackSummary }) {
  const data = s.sus.items.map((i) => ({ name: `SUS ${i.number}`, contribution: i.contribution ?? 0, text: i.text, positive: i.positive }));
  return (
    <>
      <Note>
        Each bar shows how well the app did on that statement, from 0 (worst) to 4 (best). Negative statements (2, 4, 6, 8, 10) are already flipped,
        so a longer bar is always better. The SUS score is the average of all ten, times 25.
      </Note>
      <Card title="Score of each SUS statement (0–4, higher is better)">
        <Chart h={Math.max(300, data.length * 36)}>
          <BarChart data={data} layout="vertical" margin={{ left: 10, right: 24 }}>
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={GRID} />
            <XAxis type="number" domain={[0, 4]} stroke={TERTIARY} />
            <YAxis type="category" dataKey="name" width={64} tick={{ fontSize: 12, fill: PRIMARY }} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v: any, _n: any, p: any) => [Number(v).toFixed(2), p?.payload?.text]} />
            <ReferenceLine x={2.72} stroke={BAD} strokeDasharray="4 4" />
            <Bar isAnimationActive={false} dataKey="contribution" radius={[0, 4, 4, 0]}>
              {data.map((d, i) => <Cell key={i} fill={d.contribution >= 3.2 ? GOOD : d.contribution >= 2.04 ? WARN : BAD} />)}
            </Bar>
          </BarChart>
        </Chart>
        <p style={{ fontSize: 12, color: TERTIARY, margin: '4px 0 0' }}>Dotted line = 2.72, which matches the 68 average.</p>
      </Card>
      <table style={tableStyle}>
        <thead><tr><Th style={{ width: 70 }}>#</Th><Th>Statement</Th><Th style={{ width: 110 }}>Average (1–5)</Th><Th style={{ width: 110 }}>Score (0–4)</Th></tr></thead>
        <tbody>
          {s.sus.items.map((i) => (
            <tr key={i.number}>
              <Td>{i.number}</Td>
              <Td>{i.text} <span style={{ fontSize: 11, color: TERTIARY }}>({i.positive ? 'positive' : 'negative'})</span></Td>
              <Td>{fmt(i.mean, 2)}</Td>
              <Td style={{ fontWeight: 700 }}>{fmt(i.contribution, 2)}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Functionality({ s }: { s: FeedbackSummary }) {
  const items = s.functionality.items.map((i) => ({ name: `F${i.number}`, mean: i.mean ?? 0, text: i.text }));
  return (
    <>
      <Note>Average answer from 1 (strongly disagree) to 5 (strongly agree). Completeness is F1 to F4, correctness is F5 to F8, appropriateness is F9 to F12. 3.5 and above is a good result.</Note>
      <div style={grid2}>
        <Card title="By characteristic (1–5)">
          <Chart h={240}>
            <BarChart data={s.functionality.subscales.map((x) => ({ name: x.label, mean: x.mean ?? 0 }))} margin={{ left: -10 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID} />
              <XAxis dataKey="name" tick={{ fontSize: 12, fill: PRIMARY }} />
              <YAxis domain={[0, 5]} stroke={TERTIARY} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => [Number(v).toFixed(2), 'Average']} />
              <ReferenceLine y={3.5} stroke={BAD} strokeDasharray="4 4" />
              <Bar isAnimationActive={false} dataKey="mean" fill={PRIMARY} radius={[4, 4, 0, 0]} />
            </BarChart>
          </Chart>
        </Card>
        <Card title="Each statement (1–5)">
          <Chart h={240}>
            <BarChart data={items} margin={{ left: -10 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: PRIMARY }} />
              <YAxis domain={[0, 5]} stroke={TERTIARY} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v: any, _n: any, p: any) => [Number(v).toFixed(2), p?.payload?.text]} />
              <ReferenceLine y={3.5} stroke={BAD} strokeDasharray="4 4" />
              <Bar isAnimationActive={false} dataKey="mean" radius={[4, 4, 0, 0]}>
                {items.map((d, i) => <Cell key={i} fill={d.mean >= 4 ? GOOD : d.mean >= 3.5 ? SECONDARY : d.mean >= 3 ? WARN : BAD} />)}
              </Bar>
            </BarChart>
          </Chart>
        </Card>
      </div>
      <table style={tableStyle}>
        <thead><tr><Th style={{ width: 60 }}>#</Th><Th>Statement</Th><Th style={{ width: 150 }}>Characteristic</Th><Th style={{ width: 90 }}>Average</Th></tr></thead>
        <tbody>
          {s.functionality.items.map((i) => (
            <tr key={i.number}><Td>F{i.number}</Td><Td>{i.text}</Td><Td style={{ textTransform: 'capitalize' }}>{i.group}</Td><Td style={{ fontWeight: 700 }}>{fmt(i.mean, 2)}</Td></tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Checklist({ s, role }: { s: FeedbackSummary; role: Role | '' }) {
  const roles: Role[] = role ? [role] : ['student', 'teacher'];
  return (
    <>
      <Note>Did each feature work? Testers leave a row blank if they did not try it, shown as "Not tried".</Note>
      {roles.map((r) => {
        const data = s.checklist[r].map((f) => ({ name: f.label, 'Works fully': f.full, 'Works partly': f.partly, 'Does not work': f.none, 'Not tried': f.untried }));
        return (
          <Card key={r} title={`${roleLabel(r)} features`}>
            <Chart h={Math.max(280, data.length * 44)}>
              <BarChart data={data} layout="vertical" margin={{ left: 20, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={GRID} />
                <XAxis type="number" allowDecimals={false} stroke={TERTIARY} />
                <YAxis type="category" dataKey="name" width={200} tick={{ fontSize: 12, fill: PRIMARY }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend />
                <Bar dataKey="Works fully" stackId="a" isAnimationActive={false} fill={GOOD} />
                <Bar dataKey="Works partly" stackId="a" isAnimationActive={false} fill={WARN} />
                <Bar dataKey="Does not work" stackId="a" isAnimationActive={false} fill={BAD} />
                <Bar dataKey="Not tried" stackId="a" isAnimationActive={false} fill={NEUTRAL} />
              </BarChart>
            </Chart>
          </Card>
        );
      })}
    </>
  );
}

function Study({ s, role }: { s: FeedbackSummary; role: Role | '' }) {
  const roles: Role[] = role ? [role] : ['student', 'teacher'];
  const would = [{ name: 'Yes', count: s.would_use.yes ?? 0, fill: GOOD }, { name: 'Maybe', count: s.would_use.maybe ?? 0, fill: WARN }, { name: 'No', count: s.would_use.no ?? 0, fill: BAD }];
  return (
    <>
      <Note>
        Extra questions added for the study. Average from 1 (strongly disagree) to 5 (strongly agree).
        Net Promoter Score (NPS) = % who chose 9–10 minus % who chose 0–6.
      </Note>
      <div style={grid2}>
        {roles.map((r) => {
          const rows = s.extra[r].map((e) => ({ name: e.text, mean: e.mean ?? 0, n: e.n }));
          return (
            <Card key={r} title={`${roleLabel(r)} questions (1–5)`}>
              {rows.every((x) => x.n === 0) ? <Empty /> : (
                <>
                  {rows.map((x) => (
                    <div key={x.name} style={{ marginBottom: 14 }}>
                      <div style={{ fontSize: 13, color: PRIMARY, marginBottom: 4 }}>{x.name}</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{ flex: 1, height: 12, background: GRID, borderRadius: 6, overflow: 'hidden' }}>
                          <div style={{ width: `${(x.mean / 5) * 100}%`, height: '100%', background: x.mean >= 4 ? GOOD : x.mean >= 3 ? SECONDARY : BAD }} />
                        </div>
                        <strong style={{ width: 70, fontSize: 13, color: PRIMARY }}>{x.n ? x.mean.toFixed(2) : '—'} <span style={{ fontWeight: 400, color: TERTIARY }}>({x.n})</span></strong>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </Card>
          );
        })}
        <Card title="Would recommend TLEQuest (0–10)">
          <Chart h={230}>
            <BarChart data={s.recommend.distribution} margin={{ left: -10 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID} />
              <XAxis dataKey="score" tick={{ fontSize: 12, fill: PRIMARY }} />
              <YAxis allowDecimals={false} stroke={TERTIARY} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => [v, 'Testers']} labelFormatter={(l) => `Score ${l}`} />
              <Bar isAnimationActive={false} dataKey="count" radius={[4, 4, 0, 0]}>
                {s.recommend.distribution.map((d, i) => <Cell key={i} fill={d.score >= 9 ? GOOD : d.score >= 7 ? WARN : BAD} />)}
              </Bar>
            </BarChart>
          </Chart>
          <p style={{ fontSize: 13, color: TERTIARY, margin: '6px 0 0' }}>
            Promoters {s.recommend.promoters} · Passives {s.recommend.passives} · Detractors {s.recommend.detractors} · NPS <strong style={{ color: PRIMARY }}>{s.recommend.nps ?? '—'}</strong>
          </p>
        </Card>
        <Card title="Would use TLEQuest again in TLE class">
          <Chart h={230}>
            <BarChart data={would} margin={{ left: -10 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID} />
              <XAxis dataKey="name" tick={{ fontSize: 12, fill: PRIMARY }} />
              <YAxis allowDecimals={false} stroke={TERTIARY} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => [v, 'Testers']} />
              <Bar isAnimationActive={false} dataKey="count" radius={[4, 4, 0, 0]}>{would.map((d, i) => <Cell key={i} fill={d.fill} />)}</Bar>
            </BarChart>
          </Chart>
        </Card>
      </div>
    </>
  );
}

const COMMENT_COLS: { key: 'liked' | 'confusing' | 'broken' | 'change'; title: string; color: string }[] = [
  { key: 'liked', title: 'Liked most', color: GOOD },
  { key: 'confusing', title: 'Confusing or hard', color: WARN },
  { key: 'broken', title: 'Did not work or wrong result', color: BAD },
  { key: 'change', title: 'Change or add', color: SECONDARY },
];

function Comments({ rows, onOpen }: { rows: FeedbackResponse[]; onOpen: (r: FeedbackResponse) => void }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16, alignItems: 'start' }}>
      {COMMENT_COLS.map((c) => {
        const list = rows.filter((r) => r[c.key].trim());
        return (
          <div key={c.key} style={{ ...cardBox, borderTop: `4px solid ${c.color}` }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 15, color: PRIMARY }}>{c.title} <span style={{ fontWeight: 400, color: TERTIARY }}>({list.length})</span></h3>
            {list.length === 0 ? <Empty /> : list.map((r) => (
              <button key={r.id} onClick={() => onOpen(r)} style={commentBtn}>
                <div style={{ fontSize: 14, color: PRIMARY, whiteSpace: 'pre-wrap' }}>{r[c.key]}</div>
                <div style={{ fontSize: 11, color: TERTIARY, marginTop: 4 }}>@{r.username} · {roleLabel(r.role)}</div>
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function Responses({ rows, onOpen }: { rows: FeedbackResponse[]; onOpen: (r: FeedbackResponse) => void }) {
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return rows;
    return rows.filter((r) => [r.username, r.full_name, r.phone_model, r.grade_section, r.liked, r.confusing, r.broken, r.change].join(' ').toLowerCase().includes(t));
  }, [rows, q]);
  return (
    <>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, username, phone or comment" aria-label="Search responses" style={{ ...selectStyle, width: '100%', maxWidth: 420, marginBottom: 14 }} />
      <div style={{ overflowX: 'auto' }}>
        <table style={tableStyle}>
          <thead><tr><Th>Tester</Th><Th>Role</Th><Th>Phone</Th><Th>Rating</Th><Th>SUS</Th><Th>Functionality</Th><Th>Sent</Th></tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} onClick={() => onOpen(r)} style={{ cursor: 'pointer' }}>
                <Td><strong>{r.full_name || r.username}</strong><div style={{ fontSize: 12, color: SECONDARY }}>@{r.username}{r.grade_section ? ` · ${r.grade_section}` : ''}</div></Td>
                <Td>{roleLabel(r.role)}</Td>
                <Td>{r.phone_model}</Td>
                <Td>{r.overall_rating} ★</Td>
                <Td style={{ fontWeight: 700 }}>{fmt(r.sus_score)}</Td>
                <Td>{fmt(r.functionality_mean, 2)}</Td>
                <Td style={{ fontSize: 12 }}>{when(r.updated_at)}</Td>
              </tr>
            ))}
            {shown.length === 0 && <tr><Td style={{ fontStyle: 'italic' }}>No responses match.</Td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Detail({ r, s, onClose, onDelete }: { r: FeedbackResponse; s: FeedbackSummary; onClose: () => void; onDelete: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [delError, setDelError] = useState('');
  const labels: Record<string, string> = {};
  s.checklist[r.role].forEach((f) => { labels[f.key] = f.label; });
  const extraText: Record<string, string> = {};
  s.extra[r.role].forEach((e) => { extraText[e.key] = e.text; });
  const statusText = { full: 'Works fully', partly: 'Works partly', none: 'Does not work' } as const;
  const statusColor = { full: GOOD, partly: WARN, none: BAD } as const;
  return (
    <div role="dialog" aria-modal="true" aria-label="Response details" onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(40,20,10,0.45)', zIndex: 200, display: 'flex', justifyContent: 'flex-end' }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: 'min(560px, 100%)', background: '#FFF', height: '100%', overflowY: 'auto', padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, color: PRIMARY, fontSize: 22 }}>{r.full_name || r.username}</h2>
            <div style={{ color: TERTIARY, fontSize: 13 }}>@{r.username} · {roleLabel(r.role)}{r.grade_section ? ` · ${r.grade_section}` : ''}</div>
          </div>
          <button onClick={onClose} aria-label="Close" style={{ border: 'none', background: 'none', cursor: 'pointer', color: PRIMARY }}><X size={22} /></button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10, margin: '18px 0' }}>
          <MiniStat label="SUS score" value={fmt(r.sus_score)} sub={r.sus_label} />
          <MiniStat label="Functionality" value={fmt(r.functionality_mean, 2)} sub="average of 12, out of 5" />
          <MiniStat label="Overall rating" value={`${r.overall_rating} ★`} />
          <MiniStat label="Recommend" value={r.recommend_score === null ? '—' : `${r.recommend_score}/10`} sub={r.would_use_again ? `Use again: ${r.would_use_again}` : undefined} />
        </div>
        <p style={{ fontSize: 12, color: TERTIARY, margin: '0 0 16px' }}>
          {r.phone_model}{r.android_version ? ` · Android ${r.android_version}` : ''}{r.app_version ? ` · App ${r.app_version}` : ''} · Sent {when(r.updated_at)}{r.submit_count > 1 ? ` (sent ${r.submit_count} times)` : ''}
        </p>

        <h4 style={h4}>Usability (SUS)</h4>
        <AnswerTable rows={s.sus.items.map((i, k) => ({ label: `${i.number}. ${i.text}`, value: r.sus_answers[k] }))} />
        <h4 style={h4}>Functionality</h4>
        <AnswerTable rows={s.functionality.items.map((i, k) => ({ label: `F${i.number}. ${i.text}`, value: r.functionality_answers[k] }))} />
        {Object.keys(r.extra_answers).length > 0 && (<>
          <h4 style={h4}>Study questions</h4>
          <AnswerTable rows={Object.entries(r.extra_answers).map(([k, v]) => ({ label: extraText[k] ?? k, value: v }))} />
        </>)}
        <h4 style={h4}>Feature checklist</h4>
        {s.checklist[r.role].map((f) => {
          const v = r.feature_checklist[f.key];
          return (
            <div key={f.key} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '6px 0', borderBottom: `1px solid ${GRID}`, fontSize: 13, color: PRIMARY }}>
              <span>{labels[f.key]}</span>
              <strong style={{ color: v ? statusColor[v] : TERTIARY }}>{v ? statusText[v] : 'Not tried'}</strong>
            </div>
          );
        })}
        {COMMENT_COLS.map((c) => r[c.key].trim() ? (
          <div key={c.key}><h4 style={h4}>{c.title}</h4><p style={{ margin: 0, fontSize: 14, color: PRIMARY, whiteSpace: 'pre-wrap' }}>{r[c.key]}</p></div>
        ) : null)}

        <div style={{ marginTop: 28, paddingTop: 16, borderTop: `1px solid ${GRID}` }}>
          {!confirming ? (
            <button onClick={() => setConfirming(true)} style={{ ...btn, color: '#DF1B39', background: 'none', border: '1px solid #F1B5BC', borderRadius: 10, padding: '9px 14px', cursor: 'pointer', fontWeight: 600 }}>
              <Trash2 size={15} /> Delete this review
            </button>
          ) : (
            <div style={{ background: '#FDF2F2', border: '1px solid #F8B4B4', borderRadius: 10, padding: 14 }}>
              <p style={{ margin: '0 0 10px', fontSize: 13, color: '#8A1C2B' }}>
                Delete the review of @{r.username}? It is removed from all scores and charts. This cannot be undone, but the tester can send a new review.
              </p>
              {delError && <p style={{ margin: '0 0 10px', fontSize: 13, color: '#DF1B39' }}>{delError}</p>}
              <div style={{ display: 'flex', gap: 8 }}>
                <button disabled={deleting} onClick={async () => { setDeleting(true); setDelError(''); try { await onDelete(); } catch { setDelError('Could not delete it. Please try again.'); setDeleting(false); } }}
                  style={{ background: '#DF1B39', color: '#FFF', border: 'none', borderRadius: 8, padding: '9px 14px', fontWeight: 700, cursor: 'pointer' }}>
                  {deleting ? 'Deleting…' : 'Yes, delete'}
                </button>
                <button disabled={deleting} onClick={() => setConfirming(false)} style={{ background: '#FFF', color: PRIMARY, border: `1px solid ${BORDER}`, borderRadius: 8, padding: '9px 14px', fontWeight: 600, cursor: 'pointer' }}>Cancel</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ small pieces
function Kpi({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: string; tone?: string }) {
  return (
    <div style={{ ...cardBox, padding: '14px 18px', borderLeft: tone ? `5px solid ${tone}` : cardBox.border }}>
      <div style={{ fontSize: 12, color: TERTIARY, fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: 26, color: PRIMARY, fontWeight: 800, marginTop: 2 }}>{value}</div>
      {hint && <div style={{ fontSize: 12, color: TERTIARY, marginTop: 2 }}>{hint}</div>}
    </div>
  );
}
function MiniStat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div style={{ border: `1px solid ${BORDER}`, borderRadius: 10, padding: '10px 12px' }}>
      <div style={{ fontSize: 11, color: TERTIARY, fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 800, color: PRIMARY }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: TERTIARY }}>{sub}</div>}
    </div>
  );
}
function AnswerTable({ rows }: { rows: { label: string; value: number }[] }) {
  return (
    <div>
      {rows.map((x, i) => (
        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 0', borderBottom: `1px solid ${GRID}`, fontSize: 13, color: PRIMARY }}>
          <span>{x.label}</span><strong style={{ flexShrink: 0 }}>{x.value ?? '—'}</strong>
        </div>
      ))}
    </div>
  );
}
function Note({ children }: { children: React.ReactNode }) {
  return <p style={{ background: 'var(--t-fcecd6)', border: `1px solid ${BORDER}`, borderRadius: 10, padding: '10px 14px', fontSize: 13, color: PRIMARY, margin: '0 0 18px', lineHeight: 1.5 }}>{children}</p>;
}
function Empty() { return <p style={{ color: TERTIARY, fontStyle: 'italic', margin: 0, fontSize: 13 }}>Nothing yet.</p>; }
function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <div style={{ ...cardBox, marginBottom: 20 }}><h3 style={{ margin: '0 0 12px', fontSize: 15, color: PRIMARY }}>{title}</h3>{children}</div>;
}
function Chart({ h, children }: { h: number; children: React.ReactElement }) {
  return <ResponsiveContainer width="100%" height={h}>{children}</ResponsiveContainer>;
}
function Th({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return <th style={{ textAlign: 'left', padding: '11px 14px', fontSize: 13, color: 'var(--t-f8efe6)', background: PRIMARY, fontWeight: 700, ...style }}>{children}</th>;
}
function Td({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return <td style={{ padding: '11px 14px', borderBottom: `1px solid ${GRID}`, fontSize: 14, color: PRIMARY, ...style }}>{children}</td>;
}

const cardBox: React.CSSProperties = { background: '#FFFFFF', border: `1px solid ${BORDER}`, borderRadius: 12, padding: 18, boxShadow: '0 2px 8px rgba(92,44,22,0.04)' };
const grid2: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 20 };
const tableStyle: React.CSSProperties = { width: '100%', borderCollapse: 'collapse', background: '#FFFFFF', border: `1px solid ${BORDER}` };
const btn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6 };
const selectStyle: React.CSSProperties = { padding: '9px 12px', borderRadius: 10, border: `1px solid ${BORDER}`, background: '#FFF', color: PRIMARY, fontSize: 14 };
const errBox: React.CSSProperties = { color: '#DF1B39', background: '#FDF2F2', border: '1px solid #F8B4B4', padding: '12px 16px', borderRadius: 8, marginBottom: 16 };
const emptyBox: React.CSSProperties = { ...cardBox, textAlign: 'center', padding: 36 };
const commentBtn: React.CSSProperties = { display: 'block', width: '100%', textAlign: 'left', background: 'var(--t-f8efe6)', border: 'none', borderRadius: 10, padding: '10px 12px', marginBottom: 8, cursor: 'pointer' };
const h4: React.CSSProperties = { margin: '20px 0 6px', color: PRIMARY, fontSize: 14 };
