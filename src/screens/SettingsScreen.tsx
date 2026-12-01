import { useState } from 'react';
import { Monitor, Moon, Plus, RotateCcw, Sun } from 'lucide-react';
import { BackupCard } from '../backup/BackupCard';
import { SyncCard } from '../sync/SyncUi';
import { useConfirm } from '../components/Confirm';
import { EditableRow } from '../components/EditableRow';
import { InstallButton } from '../components/InstallButton';
import { SortableList } from '../components/SortableList';
import { TabForm } from '../components/TabForm';
import { Loading, TopBar } from '../components/TopBar';
import * as repo from '../db/repo';
import type { TemplateTab, ThemeSetting } from '../db/types';
import { useAppActions } from '../hooks/useAppActions';
import { useInstall } from '../hooks/useInstall';
import { useLive } from '../hooks/useLive';
import { bg } from '../i18n/bg';
import { formatBytes } from '../lib/format';
import { newId } from '../lib/ids';
import { getStorageInfo } from '../lib/storage';

const THEMES: { value: ThemeSetting; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: bg.settings.themeLight, icon: Sun },
  { value: 'dark', label: bg.settings.themeDark, icon: Moon },
  { value: 'system', label: bg.settings.themeSystem, icon: Monitor },
];

export function SettingsScreen({ isDesktop }: { isDesktop: boolean }) {
  const settings = useLive(() => repo.getSettings(), []);
  const storage = useLive(() => getStorageInfo(), []);
  const { loadSample } = useAppActions();
  const install = useInstall();
  const confirm = useConfirm();
  const [form, setForm] = useState<{ tpl?: TemplateTab } | null>(null);

  if (!settings) return <Loading />;
  const template = settings.templateTabs;
  const saveTemplate = (templateTabs: TemplateTab[]) => repo.updateSettings({ templateTabs });

  const moveTpl = (id: string, to: number) => {
    const list = [...template];
    const from = list.findIndex((t) => t.id === id);
    const [item] = list.splice(from, 1);
    list.splice(to, 0, item);
    void saveTemplate(list);
  };

  const resetTpl = async () => {
    const ok = await confirm({
      title: bg.settings.templateResetTitle,
      body: bg.settings.templateResetBody,
      confirmLabel: bg.settings.templateResetConfirm,
      danger: false,
    });
    if (ok) await saveTemplate(repo.defaultTemplateTabs());
  };

  const storageText =
    storage?.persisted === true
      ? bg.settings.storagePersisted
      : storage?.persisted === false
        ? bg.settings.storageNotPersisted
        : bg.settings.storageUnknown;

  return (
    <>
      <TopBar back={!isDesktop} title={bg.settings.title} />
      <div className="screen settings">
        <SyncCard />

        <section className="card" aria-labelledby="set-install">
          <h2 id="set-install">{bg.pwa.installTitle}</h2>
          {install.installed ? (
            <p>{bg.pwa.installed}</p>
          ) : install.canInstall ? (
            <>
              <p className="hint">{bg.pwa.installHint}</p>
              <InstallButton />
            </>
          ) : (
            <p className="hint">{bg.pwa.installManual}</p>
          )}
        </section>

        <BackupCard />

        <section className="card" aria-labelledby="set-appearance">
          <h2 id="set-appearance">{bg.settings.appearance}</h2>
          <fieldset className="segmented">
            <legend className="field-label">{bg.settings.theme}</legend>
            {THEMES.map(({ value, label, icon: Icon }) => (
              <label key={value} className={settings.theme === value ? 'segment is-selected' : 'segment'}>
                <input
                  type="radio"
                  name="theme"
                  value={value}
                  checked={settings.theme === value}
                  onChange={() => void repo.updateSettings({ theme: value })}
                />
                <Icon aria-hidden />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
        </section>

        <section className="card" aria-labelledby="set-template">
          <h2 id="set-template">{bg.settings.template}</h2>
          <p className="hint">{bg.settings.templateHint}</p>
          {template.length === 0 ? (
            <p className="muted">{bg.settings.templateEmpty}</p>
          ) : (
            <SortableList
              items={template}
              getLabel={(t) => t.name}
              onMove={moveTpl}
              renderItem={(t) => <EditableRow name={t.name} color={t.color} onEdit={() => setForm({ tpl: t })} />}
            />
          )}
          <div className="row-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setForm({})}>
              <Plus aria-hidden />
              {bg.settings.templateAdd}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => void resetTpl()}>
              <RotateCcw aria-hidden />
              {bg.settings.templateReset}
            </button>
          </div>
        </section>

        <section className="card" aria-labelledby="set-storage">
          <h2 id="set-storage">{bg.settings.storage}</h2>
          <p>{storageText}</p>
          {storage?.usage != null && storage.quota != null && (
            <p className="muted small">{bg.settings.storageUsage(formatBytes(storage.usage), formatBytes(storage.quota))}</p>
          )}
        </section>

        <section className="card" aria-labelledby="set-sample">
          <h2 id="set-sample">{bg.settings.sample}</h2>
          <p className="hint">{bg.settings.sampleHint}</p>
          <button type="button" className="btn btn-secondary" onClick={() => void loadSample()}>
            {bg.analyzers.loadSample}
          </button>
        </section>

        <section className="card" aria-labelledby="set-about">
          <h2 id="set-about">{bg.settings.about}</h2>
          <p>{bg.settings.aboutBody}</p>
          <p>
            <a href={`${import.meta.env.BASE_URL}privacy.html`} target="_blank" rel="noopener">
              {bg.settings.privacy}
            </a>
          </p>
          <p className="muted small">{bg.settings.version(`${__APP_VERSION__} (${__APP_BUILD__})`)}</p>
        </section>
      </div>

      <TabForm
        open={form !== null}
        initial={form?.tpl ? { name: form.tpl.name, color: form.tpl.color } : undefined}
        onClose={() => setForm(null)}
        onDelete={
          form?.tpl
            ? () => {
                const id = form.tpl!.id;
                setForm(null);
                void saveTemplate(template.filter((x) => x.id !== id));
              }
            : undefined
        }
        onSubmit={async (input) => {
          const name = input.name.trim();
          const edited = form?.tpl;
          await saveTemplate(
            edited
              ? template.map((t) => (t.id === edited.id ? { ...t, name, color: input.color } : t))
              : [...template, { id: newId(), name, color: input.color }],
          );
          setForm(null);
        }}
      />
    </>
  );
}
