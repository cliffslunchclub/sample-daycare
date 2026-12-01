import { useEffect, useState } from 'react';
import { pb } from './api';
export type PublicSubstitutionSchedule = {
  school_name: string; as_of: string;
  days: { day: string; entries: { classroom: string; student: string; substitution: string }[] }[];
  legend: { label: string; description: string }[];
};
export function PublicSubstitutions({ slug, onUnavailable }: { slug: string; onUnavailable: () => void }) {
  const [data, setData] = useState<PublicSubstitutionSchedule | null>(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true; setLoading(true); setError('');
    void pb.send<PublicSubstitutionSchedule>(`/api/public-substitutions/${encodeURIComponent(slug)}`, { method: 'GET', requestKey: null }).then(result => {
      if (active) setData(result);
    }).catch(error => {
      if (!active) return;
      setData(null);
      if (error?.status === 404) { onUnavailable(); return; }
      setError('Substitutions are unavailable right now. Please try refreshing.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [slug, revision]);
  useEffect(() => {
    const refresh = () => setRevision(value => value + 1);
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);
  return <section className="public-substitutions panel" aria-label="Current Substitutions" aria-busy={loading}>
    <div className="section-heading"><div><h2>Weekly Recurring Substitutions</h2><p className="muted small">The current saved schedule repeats each week.</p></div><button className="outline" disabled={loading} onClick={() => setRevision(value => value + 1)}>{loading ? 'Refreshing…' : 'Refresh'}</button></div>
    {error ? <p role="alert" className="notice error">{error}</p> : loading ? <p role="status" className="muted">Loading substitutions…</p> : data && <PublicSubstitutionTable data={data} />}
  </section>;
}
export function PublicSubstitutionTable({ data }: { data: PublicSubstitutionSchedule }) {
  const date = `${data.as_of.slice(5, 7)}-${data.as_of.slice(8, 10)}-${data.as_of.slice(0, 4)}`;
  return <><p className="muted small">As of {date}</p><p className="public-substitution-scroll-hint muted small">Swipe to see all weekdays.</p><div className="table-scroll" tabIndex={0} aria-label="Weekly substitutions by weekday"><table className="public-substitution-table"><caption className="sr-only">{data.school_name} weekly recurring substitutions</caption><thead><tr>{data.days.map(day => <th key={day.day} scope="col">{day.day}</th>)}</tr></thead><tbody><tr>{data.days.map(day => <td key={day.day}>{day.entries.length ? <ul className="public-substitution-entries">{day.entries.map((entry, index) => <li key={`${entry.classroom}:${entry.student}:${index}`}><span className="public-substitution-classroom">{entry.classroom}</span><strong>{entry.student}</strong><span>Substitution: {entry.substitution}</span></li>)}</ul> : <p className="muted small">No recurring substitutions</p>}</td>)}</tr></tbody></table></div><div className="public-substitution-legend"><h3>Substitution Legend</h3><dl className="public-sub-options">{data.legend.map((option, index) => <div key={index}><dt>{option.label}</dt><dd>{option.description || 'Please confirm this option with your school administrator'}</dd></div>)}</dl></div></>;
}
export function PublicSubstitutionVisibility({ school, onRefresh }: { school: { id: string; public_slug: string; allow_substitutions: boolean; public_substitutions_enabled?: boolean }; onRefresh: () => Promise<void> }) {
  const [saving, setSaving] = useState(false), [notice, setNotice] = useState('');
  const enabled = school.public_substitutions_enabled ?? school.public_slug === 'lightbridge-bergenfield';
  async function save(value: boolean) {
    setSaving(true); setNotice('');
    try { await pb.send('/api/public-substitutions-settings', { method: 'POST', body: { daycare: school.id, enabled: value }, requestKey: null }); await onRefresh(); setNotice('Public substitution visibility saved.'); }
    catch { setNotice('Could not save public substitution visibility. Please try again.'); }
    finally { setSaving(false); }
  }
  return <div className="public-substitution-setting"><label className="checkline"><input type="checkbox" checked={enabled} disabled={saving} onChange={event => void save(event.target.checked)} /> Show Current Substitutions on public menu</label><p className="muted small">Shows classroom, first name and last initial, and the recurring substitution. Staff access is managed separately.{!school.allow_substitutions && ' Enable substitutions above to make the public tab available.'}</p>{(saving || notice) && <p className="small" role="status">{saving ? 'Saving…' : notice}</p>}</div>;
}
