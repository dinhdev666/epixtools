import {
  AppWindow,
  ArrowRightLeft,
  Braces,
  Camera,
  Crop,
  FileJson,
  Hash,
  ImageDown,
  KeyRound,
  Monitor,
  MonitorPlay,
  Palette,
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
  convert: ArrowRightLeft,
  password: KeyRound,
  json: FileJson,
  exif: Camera,
  color: Palette,
};
