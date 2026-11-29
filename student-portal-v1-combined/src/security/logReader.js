// SEC-06.6: reads the most recent security events for the admin log page.
// Only the end of the file is read, so a large log does not slow the page down.

const fs = require('fs');
const { LOG_FILE } = require('./logger');

const READ_BYTES = 512 * 1024; // last 512 KB of the log

// Fields shown in their own columns; everything else is shown under "Details"
const MAIN_FIELDS = ['time', 'level', 'event', 'outcome', 'userId', 'role', 'ip', 'method', 'path'];
const HIDDEN_FIELDS = ['app', 'pid', 'hostname', 'requestId', 'msg'];

async function readRecentEvents(limit) {
  let handle;
  try {
    handle = await fs.promises.open(LOG_FILE, 'r');
  } catch {
    return []; // no log file yet
  }

  try {
    const { size } = await handle.stat();
    const start = Math.max(0, size - READ_BYTES);
    const buffer = Buffer.alloc(size - start);
    await handle.read(buffer, 0, buffer.length, start);

    const lines = buffer.toString('utf8').split('\n');
    if (start > 0) lines.shift(); // the first line may be cut in half

    const events = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const entry = JSON.parse(line);
        if (!entry.event) continue;
        const details = {};
        for (const [key, value] of Object.entries(entry)) {
          if (!MAIN_FIELDS.includes(key) && !HIDDEN_FIELDS.includes(key)) details[key] = value;
        }
        // Stack traces are long; show only their first line here (the full trace stays in the file)
        if (details.err && details.err.stack) {
          details.err = { type: details.err.type, message: details.err.message };
        }
        // Details as "key: value" pairs for display (values shown as text; the page escapes them)
        const detailPairs = Object.entries(details).map(([key, value]) => [
          key,
          Array.isArray(value) ? value.join(', ') : typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value),
        ]);
        events.push({ ...entry, details: detailPairs });
      } catch {
        // skip lines that are not valid JSON
      }
    }
    return events.slice(-limit).reverse(); // newest first
  } finally {
    await handle.close();
  }
}

module.exports = { readRecentEvents };
