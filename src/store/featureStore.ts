/**
 * 功能开关状态（V4-T18）：从 /api/features 拉取，供前端 UI 按开关显示/隐藏功能。
 * 与后端 featureFlags.ts 对应；后端才是真正强制点，前端只做体验优化（隐藏不可用入口）。
 */
import { create } from 'zustand';

interface FeatureState {
  flags: Record<string, boolean>;
  loaded: boolean;
  load: () => Promise<void>;
  isOn: (key: string) => boolean;
}

export const useFeatureStore = create<FeatureState>((set, get) => ({
  flags: {},
  loaded: false,
  load: async () => {
    try {
      const res = await fetch('/api/features', { credentials: 'same-origin' });
      const data = await res.json() as { features?: Record<string, boolean> };
      set({ flags: data.features ?? {}, loaded: true });
    } catch {
      set({ loaded: true }); // 拉取失败时保持默认（不隐藏任何入口，后端仍强制）
    }
  },
  isOn: (key: string) => {
    const flags = get().flags;
    return key in flags ? flags[key] : true; // 未配置默认开
  },
}));
