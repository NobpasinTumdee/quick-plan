import type { DictKey } from '../../i18n';

export interface Command {
  id: string;
  label: DictKey;
  /** extra searchable words */
  keywords?: string;
  shortcut?: string;
  /** context-menu group (commands with a group appear in the right-click menu) */
  menu?: 'edit' | 'arrange' | 'view' | 'room';
  enabled?: () => boolean;
  run: () => void;
}

const commands = new Map<string, Command>();

/** Commands are shared by the context menu and the Ctrl+K palette. */
export function registerCommand(c: Command): void {
  commands.set(c.id, c);
}
export function allCommands(): Command[] {
  return [...commands.values()];
}
export function runCommand(id: string): void {
  const c = commands.get(id);
  if (c && (!c.enabled || c.enabled())) c.run();
}
