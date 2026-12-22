import { useCallback, useEffect, useMemo, useState } from 'react';
import { useT, useLang } from '../../i18n';
import { LangButton, ThemeButton } from '../ThemeButton';
import { repo, requestPersistence, storageEstimate, type ProjectMeta } from '../../state/persistence';
import { createFromTemplate, TEMPLATE_IDS, type TemplateId } from '../../core/templates';
import { navigate } from '../../app/router';
import { importProjectFile, pickProjectFile } from '../../io/files';
import { importErrorMessage } from '../importErrors';
import { Dialog, ConfirmDialog, PromptDialog } from '../dialogs/Dialog';
import dstyles from '../dialogs/Dialog.module.css';
import styles from './HomePage.module.css';

const EXPORT_REMIND_MS = 7 * 24 * 3600 * 1000;

function Thumb({ blob, name }: { blob?: Blob; name: string }) {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  return url ? <img src={url} alt={name} /> : <span aria-hidden="true">▣</span>;
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}

export function NewProjectDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const lang = useLang();
  const [tpl, setTpl] = useState<TemplateId>('blank');
  const [name, setName] = useState('');
  const create = async () => {
    const p = createFromTemplate(tpl, name.trim() || (tpl === 'blank' ? t('home.untitled') : t(`template.${tpl}`)), lang);
    await repo.save(p, { dirtySinceExport: false });
    void requestPersistence();
    onClose();
    navigate({ name: 'editor', projectId: p.id });
  };
  return (
    <Dialog
      title={t('home.new')}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button className="btn btn-primary" onClick={create}>
            {t('common.create')}
          </button>
        </>
      }
    >
      <div className={dstyles.row}>
        <label htmlFor="np-name">{t('home.projectName')}</label>
        <input id="np-name" className="input" style={{ flex: 1 }} value={name} placeholder={tpl === 'blank' ? t('home.untitled') : t(`template.${tpl}`)} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} autoFocus />
      </div>
      <div className={dstyles.templates} role="group" aria-label={t('home.templates')}>
        {TEMPLATE_IDS.map((id) => (
          <button key={id} className={dstyles.template} aria-pressed={tpl === id} onClick={() => setTpl(id)} onDoubleClick={create}>
            <strong>{t(`template.${id}`)}</strong>
            <span>{t(`template.${id}.desc`)}</span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}

export function HomePage() {
  const t = useT();
  const [list, setList] = useState<ProjectMeta[] | null>(null);
  const [dialog, setDialog] = useState<null | { kind: 'new' } | { kind: 'rename' | 'delete'; p: ProjectMeta }>(null);
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const refresh = useCallback(() => {
    repo.list().then(setList, (e) => setError(String(e)));
    storageEstimate().then(setUsage);
  }, []);
  useEffect(refresh, [refresh]);

  const doImport = async (file: File | null) => {
    if (!file) return;
    try {
      const id = await importProjectFile(file);
      navigate({ name: 'editor', projectId: id });
    } catch (e) {
      setError(importErrorMessage(e));
    }
  };

  const stale = list?.some((p) => p.dirtySinceExport && Date.now() - Date.parse(p.lastExportedAt ?? p.createdAt) > EXPORT_REMIND_MS);

  return (
    <div
      className={styles.page}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        void doImport(e.dataTransfer.files[0] ?? null);
      }}
    >
      <header className={styles.header}>
        <div className={styles.logo}>
          <img className={styles.logoImg} src={`${import.meta.env.BASE_URL}logo-192.png`} alt="" width={36} height={36} /> {t('app.name')}
        </div>
        <span className="muted">{t('app.tagline')}</span>
        <div className={styles.spacer} />
        <LangButton />
        <ThemeButton />
      </header>
      <main className={styles.main}>
        <div className={styles.titleRow}>
          <h1>{t('home.title')}</h1>
          <button className="btn" onClick={async () => doImport(await pickProjectFile())}>
            {t('home.import')}
          </button>
          <button className="btn btn-primary" onClick={() => setDialog({ kind: 'new' })}>
            {t('home.new')}
          </button>
        </div>
        <div className={styles.banner} role="note">
          {t('home.storageNote')}
          {stale && <strong> {t('home.exportReminder')}</strong>}
        </div>
        {error && (
          <div className={`${styles.banner} ${styles.error}`} role="alert">
            {error}{' '}
            <button className="btn btn-ghost" onClick={() => setError(null)}>
              ✕
            </button>
          </div>
        )}
        {dragOver && <div className={styles.dropHint}>{t('home.dropHint')}</div>}
        {list === null ? null : list.length === 0 ? (
          <div className={styles.empty}>
            <h2>{t('home.empty.title')}</h2>
            <p className="muted">{t('home.empty.body')}</p>
            <button className="btn btn-primary" onClick={() => setDialog({ kind: 'new' })}>
              {t('home.new')}
            </button>
          </div>
        ) : (
          <div className={styles.grid}>
            {list.map((p) => (
              <div key={p.id} className={styles.card}>
                <button className={styles.thumb} onClick={() => navigate({ name: 'editor', projectId: p.id })} aria-label={`${t('common.open')} ${p.name}`}>
                  <Thumb blob={p.thumbnail} name={p.name} />
                </button>
                <div className={styles.cardBody}>
                  <span className={styles.cardName} title={p.name}>
                    {p.name}
                  </span>
                  <span className="muted">{t('home.updated', { date: new Date(p.updatedAt).toLocaleString() })}</span>
                  <span className="muted">
                    {fmtBytes(p.sizeBytes)} · {p.lastExportedAt ? t('home.exportedAt', { date: new Date(p.lastExportedAt).toLocaleDateString() }) : t('home.neverExported')}
                  </span>
                </div>
                <div className={styles.cardActions}>
                  <button className="btn btn-ghost" onClick={() => setDialog({ kind: 'rename', p })}>
                    {t('common.rename')}
                  </button>
                  <button
                    className="btn btn-ghost"
                    onClick={async () => {
                      await repo.duplicate(p.id, t('home.copyOf', { name: p.name }));
                      refresh();
                    }}
                  >
                    {t('common.duplicate')}
                  </button>
                  <button className="btn btn-ghost" onClick={() => setDialog({ kind: 'delete', p })}>
                    {t('common.delete')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        {usage && usage.quota > 0 && (
          <p className="muted" style={{ marginTop: 20, fontSize: 12 }}>
            {t('home.storageUsage', { used: fmtBytes(usage.usage), quota: fmtBytes(usage.quota) })}
            {usage.usage / usage.quota > 0.8 && <strong> {t('home.storageLow')}</strong>}
          </p>
        )}
      </main>
      {dialog?.kind === 'new' && <NewProjectDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === 'rename' && (
        <PromptDialog
          title={t('common.rename')}
          initial={dialog.p.name}
          okLabel={t('common.save')}
          onOk={async (v) => {
            await repo.rename(dialog.p.id, v);
            refresh();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title={t('home.deleteTitle')}
          message={t('home.deleteBody', { name: dialog.p.name })}
          confirmLabel={t('common.delete')}
          danger
          onConfirm={async () => {
            await repo.remove(dialog.p.id);
            refresh();
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
