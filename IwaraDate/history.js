'use strict';
// Pure matching code. A download's local path or URL never goes to the page.
function iwaraRecord(item) {
  if (item.state !== 'complete' || item.incognito || !item.endTime) return null;
  const hit = /\[([a-z0-9_-]{5,32})\](?:\s*\[(?:source|original|\d{3,4}p?)\])?(?:\s*\(\d+\))?\.(?:mp4|mkv|webm|mov|m4v)$/i.exec(item.filename);
  if (!hit) return null;
  const fromSite = [item.url, item.finalUrl, item.referrer].some(raw => {
    if (!raw) return false;
    try {
      const u = new URL(raw);
      return /^https?:$/.test(u.protocol) && /(^|\.)iwara\.(tv|ai|moe)$/i.test(u.hostname);
    } catch { return false; }
  });
  const when = Date.parse(item.endTime);
  return fromSite && Number.isFinite(when) && when > 0 ? {id: hit[1], when} : null;
}
function indexHistory(items) {
  const latest = new Map();
  let count = 0;
  for (const item of items) {
    const match = iwaraRecord(item);
    if (!match) continue;
    count++;
    if ((latest.get(match.id) || 0) < match.when) latest.set(match.id, match.when);
  }
  return {latest, count};
}
if (typeof module !== 'undefined') module.exports = {iwaraRecord, indexHistory};
