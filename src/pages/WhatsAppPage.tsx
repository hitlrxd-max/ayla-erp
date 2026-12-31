import {useCallback, useEffect, useState} from 'react';
import {Settings, Smartphone} from 'lucide-react';
import {
  getWhatsAppDrafts,
  getWhatsAppLogs,
  getWhatsAppSectionMappings,
  getWhatsAppSettings,
  getWhatsAppTemplates,
} from '../db/whatsappRepository';
import type {
  WhatsAppDraft,
  WhatsAppLog,
  WhatsAppSectionMapping,
  WhatsAppSettings,
  WhatsAppTemplate,
} from '../types';
import {DailyAnnouncementTab} from './whatsapp/DailyAnnouncementTab';
import {DraftsTab} from './whatsapp/DraftsTab';
import {GroupMappingTab} from './whatsapp/GroupMappingTab';
import {LogsTab} from './whatsapp/LogsTab';
import {SettingsModal} from './whatsapp/SettingsModal';
import {TemplatesTab} from './whatsapp/TemplatesTab';
import {lavenderBtnClass} from '../components/ui';

type WhatsAppTab = 'daily' | 'groups' | 'drafts' | 'logs' | 'templates';

const DEFAULT_SETTINGS: WhatsAppSettings = {
  id: 1,
  uuid: '',
  connected_phone: '',
  manager_phone: '',
  school_signature: '',
  default_country_code: '+218',
  mode: 'manual',
  updated_at: '',
};

export function WhatsAppPage({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [activeTab, setActiveTab] = useState<WhatsAppTab>('daily');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [settings, setSettings] = useState<WhatsAppSettings>(DEFAULT_SETTINGS);
  const [mappings, setMappings] = useState<WhatsAppSectionMapping[]>([]);
  const [drafts, setDrafts] = useState<WhatsAppDraft[]>([]);
  const [logs, setLogs] = useState<WhatsAppLog[]>([]);
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
  const [logStatusFilter, setLogStatusFilter] = useState<string>('all');

  const loadAll = useCallback(async () => {
    const [s, m, d, l, t] = await Promise.all([
      getWhatsAppSettings(),
      getWhatsAppSectionMappings(),
      getWhatsAppDrafts(),
      getWhatsAppLogs(logStatusFilter),
      getWhatsAppTemplates(),
    ]);
    setSettings(s);
    setMappings(m);
    setDrafts(d);
    setLogs(l);
    setTemplates(t);
  }, [logStatusFilter]);

  useEffect(() => {
    void loadAll();
  }, [refreshKey, loadAll]);

  const handleChanged = () => {
    void loadAll();
    onDataChanged();
  };

  const isConnected = Boolean(settings.connected_phone.trim() && settings.mode === 'connected');

  const tabs: Array<{id: WhatsAppTab; label: string; count?: number}> = [
    {id: 'daily', label: 'الإعلان اليومي'},
    {id: 'groups', label: 'ربط المجموعات'},
    {id: 'drafts', label: 'المسودات', count: drafts.length},
    {id: 'logs', label: 'السجل'},
    {id: 'templates', label: 'القوالب'},
  ];

  return (
    <div className="space-y-4">
      {/* Connection Status Header Card (Real DB State) */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#DBB5EE]/35 text-[#4C0585]">
            <Smartphone className="h-6 w-6" />
          </div>
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-bold text-[#1F0D30]">حالة اتصال واتساب</h2>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {isConnected ? (
                <>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-bold text-emerald-700">
                    متصل محلياً
                  </span>
                  <span className="font-semibold text-[#422859] tabular-nums" dir="ltr">
                    {settings.connected_phone}
                  </span>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-bold text-amber-800">
                    غير مربوط بـ API
                  </span>
                  <span className="text-[#6E5A7F]">
                    وضع يدوي (<span dir="ltr">wa.me</span> / نسخ الرسالة)
                  </span>
                  {settings.connected_phone.trim() && (
                    <span className="font-semibold text-[#4C0585] tabular-nums" dir="ltr">
                      {settings.connected_phone}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className={lavenderBtnClass}
        >
          <Settings className="h-4 w-4" />
          إعدادات الربط المحلي
        </button>
      </section>

      {/* Five Exact Tabs Bar */}
      <nav
        aria-label="تبويبات واتساب"
        className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] px-3 py-2.5 shadow-[0_1px_3px_rgba(76,5,133,0.04)] sm:justify-start"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition duration-150 whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-[#4C0585] text-[#FFFDFE] shadow-sm shadow-[#4C0585]/20'
                  : 'text-[#422859] hover:bg-[#F3E7FA] hover:text-[#4C0585]'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span
                  className={`inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
                    isActive
                      ? 'bg-[#DBB5EE]/30 text-[#FFFDFE]'
                      : 'bg-[#F3E7FA] text-[#4C0585]'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Active Tab Content */}
      {activeTab === 'daily' && (
        <DailyAnnouncementTab
          mappings={mappings}
          templates={templates}
          settings={settings}
          onSettingsUpdated={(next) => setSettings(next)}
          onChanged={handleChanged}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'groups' && (
        <GroupMappingTab
          mappings={mappings}
          onChanged={handleChanged}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'drafts' && (
        <DraftsTab
          drafts={drafts}
          settings={settings}
          onChanged={handleChanged}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'logs' && (
        <LogsTab
          logs={logs}
          statusFilter={logStatusFilter}
          onStatusFilterChange={setLogStatusFilter}
          settings={settings}
          onChanged={handleChanged}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'templates' && (
        <TemplatesTab
          templates={templates}
          onChanged={handleChanged}
          onNotify={onNotify}
        />
      )}

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSaved={(next) => {
          setSettings(next);
          handleChanged();
        }}
        onNotify={onNotify}
      />
    </div>
  );
}
