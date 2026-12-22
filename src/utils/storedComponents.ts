import type { GeneratedComponent } from '../types';

export const COMPONENTS_STORAGE_KEY = 'rcg:components';

function toComponent(item: unknown): GeneratedComponent | null {
  if (typeof item !== 'object' || item === null) return null;
  const { id, prompt, code, createdAt } = item as Record<string, unknown>;

  if (typeof id !== 'string' || typeof prompt !== 'string' || typeof code !== 'string') {
    return null;
  }
  if (typeof createdAt !== 'string' && typeof createdAt !== 'number') return null;

  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return null;

  return { id, prompt, code, createdAt: date };
}

/** localStorage에서 읽은 값을 검증하고 createdAt을 Date로 되살린다. 배열이 아니면 null. */
export function parseStoredComponents(raw: unknown): GeneratedComponent[] | null {
  if (!Array.isArray(raw)) return null;

  return raw.map(toComponent).filter((item): item is GeneratedComponent => item !== null);
}
