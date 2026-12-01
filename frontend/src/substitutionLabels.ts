export const substitutionCodes = ['A', 'B', 'C', 'V', 'D', 'E', 'F', 'G'] as const;
export type SubstitutionSettings = { sub_enabled_codes?: unknown; sub_option_names?: Record<string, string> };
export function enabledSubstitutionCodes(school?: SubstitutionSettings | null): string[] {
  const selected = Array.isArray(school?.sub_enabled_codes) ? school.sub_enabled_codes : substitutionCodes.slice(0, 4);
  return substitutionCodes.filter(code => selected.includes(code));
}
export function substitutionName(school: SubstitutionSettings | null | undefined, code: string): string {
  return school?.sub_option_names?.[code]?.trim() || code;
}
