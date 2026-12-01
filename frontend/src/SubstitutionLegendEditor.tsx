import { useState } from 'react';
import { pb } from './api';
import { substitutionCodes, substitutionName, enabledSubstitutionCodes } from './substitutionLabels';
type School = { id: string; sub_option_names?: Record<string, string>; [key: string]: any };
export function SubstitutionLegendEditor({ daycare, onRefresh }: { daycare: School; onRefresh: () => Promise<void> }) {
  return <><h3>Substitution Legend</h3><p className="muted small">Enable up to eight options for this school. Label and description changes save when you leave a field. Reassign existing substitutions before switching an option off.</p><div className="legend-edit">{substitutionCodes.map(code => <LegendOption key={code} daycare={daycare} code={code} onRefresh={onRefresh} />)}</div></>;
}
function LegendOption({ daycare, code, onRefresh }: { daycare: School; code: string; onRefresh: () => Promise<void> }) {
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  async function save(field: 'name' | 'description' | 'enabled', input: HTMLInputElement | boolean) {
    const element = typeof input === 'boolean' ? null : input;
    const value = element ? element.value.trim() : input as boolean;
    const previous = field === 'enabled' ? enabledSubstitutionCodes(daycare).includes(code) : field === 'name' ? substitutionName(daycare, code) : daycare[`sub_${code.toLowerCase()}_label`] || '';
    if (value === previous) { if (element) element.value = String(value); return; }
    if (field === 'name' && !value) { setStatus('Enter a label.'); if (element) element.value = String(previous); return; }
    setSaving(previous => ({ ...previous, [field]: true })); setStatus('Saving…');
    try {
      await pb.send('/api/substitution-legend', { method: 'POST', body: { daycare: daycare.id, code, field, value }, requestKey: null });
      if (element) element.value = String(value); await onRefresh(); setStatus('Saved');
    } catch (error) { if (element) element.value = String(previous); setStatus((error as { response?: { message?: string } })?.response?.message || (error instanceof Error ? error.message : 'Could not save. Try again.')); }
    finally { setSaving(previous => ({ ...previous, [field]: false })); }
  }
  return <div className={`legend-option${enabledSubstitutionCodes(daycare).includes(code) ? '' : ' legend-option-off'}`}><label className="checkline"><input type="checkbox" aria-label={`Enable substitution ${code}`} checked={enabledSubstitutionCodes(daycare).includes(code)} disabled={Boolean(saving.enabled)} onChange={event => void save('enabled', event.target.checked)} /> Enabled</label><label>Label<input aria-label={`Substitution ${code} label`} defaultValue={substitutionName(daycare, code)} maxLength={40} disabled={saving.name} onBlur={event => void save('name', event.currentTarget)} /></label><label>Description<input aria-label={`Substitution ${code} description`} defaultValue={daycare[`sub_${code.toLowerCase()}_label`] || ''} maxLength={100} disabled={saving.description} onBlur={event => void save('description', event.currentTarget)} /></label><small role="status">{status}</small></div>;
}
