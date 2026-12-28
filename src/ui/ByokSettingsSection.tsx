import { useEffect, useState } from 'react';
import {
  type ConnectionTestResult,
  EMPTY_BYOK_CONFIG,
  normalizeByokConfig,
  testByokConnection,
} from '../api/byokClient';
import type { ByokConfig } from '../domain/types';

export interface ByokSettingsSectionProps {
  config: ByokConfig | null;
  onSave: (config: ByokConfig) => Promise<void>;
  onClear: () => Promise<void>;
}

export function ByokSettingsSection({
  config,
  onSave,
  onClear,
}: ByokSettingsSectionProps) {
  const [apiKey, setApiKey] = useState(config?.apiKey ?? '');
  const [baseUrl, setBaseUrl] = useState(config?.baseUrl ?? '');
  const [model, setModel] = useState(config?.model ?? '');
  const [showApiKey, setShowApiKey] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(
    null
  );

  useEffect(() => {
    setApiKey(config?.apiKey ?? '');
    setBaseUrl(config?.baseUrl ?? '');
    setModel(config?.model ?? '');
  }, [config]);

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setSaveMessage(null);
    setSaveError(null);
    setTestResult(null);
    setIsSaving(true);

    try {
      const normalized = normalizeByokConfig({ apiKey, baseUrl, model });
      await onSave(normalized);
      setApiKey(normalized.apiKey);
      setBaseUrl(normalized.baseUrl);
      setModel(normalized.model);
      setSaveMessage('已保存到本地浏览器');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : '保存配置失败');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleClear() {
    setSaveMessage(null);
    setSaveError(null);
    setTestResult(null);
    setIsSaving(true);

    try {
      await onClear();
      setApiKey(EMPTY_BYOK_CONFIG.apiKey);
      setBaseUrl(EMPTY_BYOK_CONFIG.baseUrl);
      setModel(EMPTY_BYOK_CONFIG.model);
      setShowApiKey(false);
      setSaveMessage('已清空本地配置');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : '清空配置失败');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleTestConnection() {
    setSaveMessage(null);
    setSaveError(null);
    setTestResult(null);
    setIsTesting(true);

    try {
      const result = await testByokConnection({ apiKey, baseUrl, model });
      setTestResult(result);
    } finally {
      setIsTesting(false);
    }
  }

  const isBusy = isSaving || isTesting;

  return (
    <section
      className="card settings-section"
      aria-labelledby="byok-settings-heading"
    >
      <div className="settings-section-header">
        <h2 id="byok-settings-heading" className="section-title">
          模型服务配置 (BYOK)
        </h2>
        <p className="settings-hint">
          API Key 仅保存在本机浏览器本地 IndexedDB 中，不会存储在服务端。支持
          DeepSeek、OpenAI 及其他 OpenAI 兼容多模态接口。
        </p>
      </div>

      <form className="settings-form" onSubmit={handleSave} noValidate>
        <div className="input-field">
          <label htmlFor="byok-api-key">API Key</label>
          <div className="secret-input-row">
            <input
              id="byok-api-key"
              type={showApiKey ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              placeholder="sk-..."
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-secondary btn-compact"
              aria-pressed={showApiKey}
              onClick={() => setShowApiKey((prev) => !prev)}
            >
              {showApiKey ? '隐藏 API Key' : '显示 API Key'}
            </button>
          </div>
        </div>

        <label className="input-field">
          <span>Base URL</span>
          <input
            type="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://api.deepseek.com/v1"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
          />
        </label>

        <label className="input-field">
          <span>Model 名称</span>
          <input
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder="例如 deepseek-chat 或 gpt-4o-mini"
            value={model}
            onChange={(e) => setModel(e.target.value)}
          />
        </label>

        {saveMessage && (
          <div className="alert-success" role="status">
            {saveMessage}
          </div>
        )}

        {saveError && (
          <div className="alert-error" role="alert">
            {saveError}
          </div>
        )}

        {testResult &&
          (testResult.ok ? (
            <div className="alert-success" role="status">
              {testResult.message}
            </div>
          ) : (
            <div className="alert-error" role="alert">
              {testResult.message}
            </div>
          ))}

        <div className="settings-actions">
          <button
            type="submit"
            className="btn btn-primary"
            disabled={isBusy}
          >
            保存配置
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={isBusy}
            onClick={handleTestConnection}
          >
            {isTesting ? '测试中...' : '测试连接'}
          </button>
          <button
            type="button"
            className="btn btn-danger-outline"
            disabled={isBusy}
            onClick={handleClear}
          >
            清空配置
          </button>
        </div>
      </form>
    </section>
  );
}
