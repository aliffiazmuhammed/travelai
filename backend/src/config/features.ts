// Fellowship is enabled unless explicitly overridden. Other features remain opt-in.
export function parseFellowshipFlag(value: string | undefined): boolean {
  return value === undefined || parseBooleanFlag(value);
}

const TRUTHY_VALUES = new Set(['true', '1', 'yes', 'on']);

export function parseBooleanFlag(value: string | undefined): boolean {
  if (value === undefined) return false;
  return TRUTHY_VALUES.has(value.trim().toLowerCase());
}
