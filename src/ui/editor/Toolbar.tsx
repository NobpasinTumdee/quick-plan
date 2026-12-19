import { useUi } from '../../state/uiStore';
import { useT } from '../../i18n';
import { TOOL_DEFS } from '../../tools/toolDefs';
import { hasTool, switchTool } from '../../tools/ToolManager';
import styles from './Editor.module.css';

export function Toolbar() {
  const t = useT();
  const tool = useUi((s) => s.tool);
  const defs = TOOL_DEFS.filter((d) => hasTool(d.id));
  const groups = [...new Set(defs.map((d) => d.group))];
  return (
    <div className={styles.toolbar} role="toolbar" aria-label={t('tool.toolbar')}>
      {groups.map((g, gi) => (
        <div key={g} className={styles.toolGroup}>
          {gi > 0 && <span className={styles.toolSep} aria-hidden="true" />}
          {defs
            .filter((d) => d.group === g)
            .map((d) => {
              const k = (d.shift ? 'Shift+' : '') + d.key.toUpperCase();
              return (
                <button
                  key={d.id}
                  className={styles.toolBtn}
                  aria-pressed={tool === d.id}
                  title={`${t(d.label)} (${k})`}
                  aria-label={`${t(d.label)} (${k})`}
                  onClick={() => switchTool(d.id)}
                >
                  <span aria-hidden="true">{d.icon}</span>
                  <span className={styles.toolKey}>{k.replace('Shift+', '⇧')}</span>
                </button>
              );
            })}
        </div>
      ))}
    </div>
  );
}
