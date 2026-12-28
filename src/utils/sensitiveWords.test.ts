import { afterEach, describe, expect, it } from 'vitest';
import { KEYS_KEPT_ON_RESET } from '../hooks/useLifeCycle';
import { applySnapshot, collectSnapshot } from '../lib/cloudSave';
import { isSyncableSaveKey } from '../lib/saveSchema';
import { NAME_CHANGE_ACCOUNT_KEYS, validatePlayerName } from './sensitiveWords';

describe('角色昵称敏感词校验与世界观用词放行', () => {
  it('放行「帝国」「皇帝」「皇上」「人民」等世界观常用词', () => {
    for (const name of ['帝国工匠', '北城皇帝', '皇上亲封', '人民之友']) {
      expect(validatePlayerName(name), name).toEqual({ valid: true });
    }
  });

  it('仍拦截政治合规、外挂与整词英文敏感词，且不误伤包含子串的正常英文名', () => {
    const political = validatePlayerName('人民日报社');
    expect(political.valid).toBe(false);
    expect(political.category).toBe('政治与合规敏感');

    const cheating = validatePlayerName('私聊加微信');
    expect(cheating.valid).toBe(false);

    expect(validatePlayerName('Augustus')).toEqual({ valid: true });
    expect(validatePlayerName('Russell')).toEqual({ valid: true });
    expect(validatePlayerName('我是US').valid).toBe(false);
  });
});

describe('改名冻结与违规记录账号级保留与云同步', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('全部改名限制与违规冻结键均在重置人生保留列表内，且允许纳入云存档快照同步', () => {
    const accountKeys = Object.values(NAME_CHANGE_ACCOUNT_KEYS);
    for (const key of accountKeys) {
      expect(KEYS_KEPT_ON_RESET.has(key), key).toBe(true);
      expect(isSyncableSaveKey(key), key).toBe(true);
    }

    localStorage.setItem(NAME_CHANGE_ACCOUNT_KEYS.violationCount, '3');
    localStorage.setItem(NAME_CHANGE_ACCOUNT_KEYS.freezeUntil, '1900000000000');
    localStorage.setItem(NAME_CHANGE_ACCOUNT_KEYS.timestamps, '[1700000000000]');
    localStorage.setItem(NAME_CHANGE_ACCOUNT_KEYS.violationLogs, '[{"id":"1"}]');

    const snapshot = collectSnapshot();
    localStorage.clear();
    applySnapshot(snapshot);

    expect(localStorage.getItem(NAME_CHANGE_ACCOUNT_KEYS.violationCount)).toBe('3');
    expect(localStorage.getItem(NAME_CHANGE_ACCOUNT_KEYS.freezeUntil)).toBe('1900000000000');
    expect(localStorage.getItem(NAME_CHANGE_ACCOUNT_KEYS.timestamps)).toBe('[1700000000000]');
    expect(localStorage.getItem(NAME_CHANGE_ACCOUNT_KEYS.violationLogs)).toBe('[{"id":"1"}]');
  });
});
