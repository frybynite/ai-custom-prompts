# Backlog

## P0

### Chunked `chrome.storage.sync` storage (unlock 100 KB sync quota)
- **Problem:** `chrome.storage.sync` enforces an 8 KB per-key limit (`QUOTA_BYTES_PER_ITEM = 8192`) alongside a 100 KB total limit (`QUOTA_BYTES = 102400`, up to 512 keys). Storing the entire config under a single `config` key caps users at 8 KB and leaves 92 KB unused.
- **Approach:**
  - On save: `JSON.stringify(config)` and split into byte-safe plain-text slices (staying under 8,192 bytes per key including JSON escaping / UTF-8) stored as `config_meta: { chunks: N, version }` + `config_0`, `config_1`, …
  - Clean up any stale higher-numbered `config_i` keys and the legacy `config` key after writing.
  - On read: concatenate `config_0..config_{N-1}` and `JSON.parse(...)`, falling back seamlessly to the legacy single `config` key when `config_meta` is absent.
  - Update `chrome.storage.onChanged` listener in `background.js` to react to `config_meta` (or `config`) changes.
  - Update `QUOTA_MESSAGE` in `config.js` to reflect the 100 KB sync limit.
  - Add Playwright tests covering multi-chunk save/load, shrinking chunk count cleanup, legacy single-key fallback, and >100 KB quota error handling.
