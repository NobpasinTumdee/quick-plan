import { customAlphabet } from 'nanoid';

const gen = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 10);

export function newId(prefix = ''): string {
  return prefix ? `${prefix}_${gen()}` : gen();
}
