import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n';

vi.mock('../../lib/authClient', () => ({
  AuthError: class AuthError extends Error {
    code: string;
    constructor(code: string) {
      super(code);
      this.code = code;
    }
  },
  fetchSeasonBoard: vi.fn().mockResolvedValue({ list: [], me: null, admin: false }),
  fetchSeasonReports: vi.fn().mockResolvedValue([]),
  moderateSeasonEntry: vi.fn().mockResolvedValue({ ok: true }),
  reportSeasonEntry: vi.fn().mockResolvedValue({ ok: true }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('排行榜页（已下线 B 站榜）', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('仅展示自建赛季榜（本赛季 / 以往赛季），不包含 B 站财富榜、推演榜与上报按钮', async () => {
    const { RankTab } = await import('./RankTab');
    const el = document.createElement('div');
    const root = createRoot(el);

    await act(async () => {
      root.render(
        createElement(RankTab, {
          canRankSeason: true,
          seasonMine: { score: 120, completedMs: null, lazy: false, achieved: 3, total: 32 },
        }),
      );
    });

    const text = el.textContent ?? '';
    expect(text).toContain('本赛季');
    expect(text).toContain('以往赛季');
    expect(text).not.toContain('帝国财富榜');
    expect(text).not.toContain('推演战绩榜');
    expect(text).not.toContain('上报我的成绩');
    expect(text).not.toContain('Toy SDK');

    act(() => root.unmount());
  });
});
