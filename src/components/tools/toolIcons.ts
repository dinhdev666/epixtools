import {
  AppWindow,
  Braces,
  Crop,
  Hash,
  ImageDown,
  Monitor,
  MonitorPlay,
  QrCode,
  Scaling,
  ScanLine,
} from 'lucide-react';
import type { ToolIcon } from '@/lib/tools/registry';

/** Shared icon map keyed by registry icon names (serializable across islands). */
export const TOOL_ICONS: Record<ToolIcon, typeof QrCode> = {
  qr: QrCode,
  compress: ImageDown,
  youtube: MonitorPlay,
  md5: Hash,
  crop: Crop,
  resize: Scaling,
  screen: Monitor,
  scan: ScanLine,
  favicon: AppWindow,
  base64: Braces,
};
