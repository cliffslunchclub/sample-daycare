import { useEffect, useState, type FormEvent } from 'react';
import { pb } from './api';
import { PageTitle } from './PageTitle';
import { CollapsiblePanel } from './CollapsiblePanel';
type SavedNotes = { body: string; revision: number; saved_at: string; saved_by: string };
function savedTime(value: string) {
  const date = new Date(value);
  if (!value || !Number.isFinite(date.getTime())) return '';
  const day = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: '2-digit', day: '2-digit', year: 'numeric' }).format(date).replace(/\//g, '-');
  const time = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(date);
  return `${day} at ${time}`;
}
export function KitchenNotes() {
  const [saved, setSaved] = useState<SavedNotes | null>(null), [body, setBody] = useState('');
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [reload, setReload] = useState(0);
  const dirty = saved !== null && body !== saved.body;
  useEffect(() => {
    let active = true; setLoading(true); setError(''); setNotice('');
    void pb.send<SavedNotes>('/api/kitchen-notes', { method: 'GET', requestKey: null }).then(result => {
      if (active) { setSaved(result); setBody(result.body); }
    }).catch(() => { if (active) setError('Kitchen notes could not be loaded. Please try again.'); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  async function save(event: FormEvent) {
    event.preventDefault(); if (!saved || saving || loading || !dirty) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const result = await pb.send<SavedNotes>('/api/kitchen-notes', { method: 'POST', body: { body, revision: saved.revision }, requestKey: null });
      setSaved(result); setBody(result.body); setNotice('Kitchen notes saved.');
    } catch (error) {
      setError((error as { response?: { message?: string } })?.response?.message || 'Kitchen notes could not be saved. Your edits are still here. Please try again.');
    } finally { setSaving(false); }
  }
  function loadLatest() {
    if (dirty && !window.confirm('Replace your unsaved edits with the latest shared kitchen notes? Copy any changes you want to keep first.')) return;
    setReload(value => value + 1);
  }
  return <section className="page-stack kitchen-notes-page"><PageTitle title="Kitchen Notes" subtitle="Shared internal prep notes for all schools. Visible to CLC super admins only." />
    <CollapsiblePanel as="form" title="Shared Kitchen Notes" className="panel kitchen-notes-panel" onSubmit={save}>
      {error && <p className="notice error" role="alert">{error}</p>}{notice && <p className="notice" role="status">{notice}</p>}
      {loading ? <p className="muted" role="status">Loading kitchen notes…</p> : <label>Notes<textarea aria-label="Kitchen notes" value={body} onChange={event => { setBody(event.target.value); setNotice(''); }} disabled={saving || !saved} maxLength={50000} rows={18} placeholder="Pasta quantities, nugget bag counts, portioning notes…" /></label>}
      <div className="kitchen-notes-actions"><div className="button-row"><button className="primary" type="submit" disabled={loading || saving || !dirty}>{saving ? 'Saving…' : 'Save Notes'}</button><button className="outline" type="button" disabled={loading || saving} onClick={loadLatest}>Load Latest Notes</button></div><span className="muted small">{dirty ? 'Unsaved changes' : saved?.saved_at ? `Last saved ${savedTime(saved.saved_at)}${saved.saved_by ? ` by ${saved.saved_by}` : ''}` : 'Changes are shared after you click Save Notes.'}</span></div>
    </CollapsiblePanel>
  </section>;
}
