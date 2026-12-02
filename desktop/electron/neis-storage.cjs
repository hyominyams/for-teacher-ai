const fs = require('node:fs');
// Atomic replacement keeps imported file records and preferences intact after restart.
module.exports = function createStorage(filename, notify = () => {}) {
  let values = Object.create(null);
  if (filename && fs.existsSync(filename)) {
    const parsed = JSON.parse(fs.readFileSync(filename, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('Invalid extension storage');
    Object.assign(values, parsed);
  }
  function commit(next) {
    if (filename) {
      fs.writeFileSync(filename + '.tmp', JSON.stringify(next), { mode: 0o600 });
      fs.renameSync(filename + '.tmp', filename);
    }
    const changes = {};
    for (const key of new Set([...Object.keys(values), ...Object.keys(next)])) {
      if (JSON.stringify(values[key]) !== JSON.stringify(next[key])) {
        changes[key] = { oldValue: values[key], newValue: next[key] };
      }
    }
    values = next;
    if (Object.keys(changes).length) notify(changes);
  }
  return {
    async get(keys) {
      if (keys == null) return structuredClone({ ...values });
      if (typeof keys === 'string') keys = [keys];
      const result = Array.isArray(keys) ? {} : { ...keys };
      for (const key of Array.isArray(keys) ? keys : Object.keys(keys)) {
        if (Object.hasOwn(values, key)) Object.defineProperty(result, key, { value: structuredClone(values[key]), enumerable: true, configurable: true });
      }
      return result;
    },
    async set(items) { commit(Object.assign(Object.create(null), values, structuredClone(items))); },
    async remove(keys) {
      const next = Object.assign(Object.create(null), values);
      for (const key of typeof keys === 'string' ? [keys] : keys) delete next[key];
      commit(next);
    },
    async clear() { commit(Object.create(null)); }
  };
};
