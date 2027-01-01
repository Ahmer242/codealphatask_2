export interface ProductContentFormData {
  shortDesc: string;
  benefitsText: string;
  ingredients: string;
  howToUse: string;
  skinTypesText: string;
  volume: string;
  ph: string;
  shelfLife: string;
  certificationsText: string;
  warnings: string;
}

export function splitContentLines(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function joinContentLines(value: unknown): string {
  if (!Array.isArray(value)) return '';
  return value
    .filter((line): line is string => typeof line === 'string')
    .join('\n');
}
