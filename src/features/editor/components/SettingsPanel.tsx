import { memo } from 'react';
import { ScreenshotUpload } from './ScreenshotUpload';
import {
  TemplateSettings,
  TextSettings,
  StyleSettings,
} from './SettingsSections';
import type { SettingsPanelProps } from '../types/components';
/** 업로드·템플릿·문구·스타일 설정 */
export const SettingsPanel = memo(function SettingsPanel({
  kind,
  preset,
  onUploading,
}: SettingsPanelProps) {
  return (
    <aside id="screenshot-settings" className="settings-panel">
      <div className="panel-heading">
        <h2>디자인 설정</h2>
      </div>
      <ScreenshotUpload kind={kind} preset={preset} onUploading={onUploading} />
      <TemplateSettings />
      <TextSettings />
      <StyleSettings kind={kind} />
    </aside>
  );
});
