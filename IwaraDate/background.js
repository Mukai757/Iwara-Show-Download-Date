'use strict';
importScripts('history.js');

// Cache only in worker memory. Rebuild from Downloads after Chrome suspends it.
// A cold search includes moved files and is restricted to Iwara source URLs.
let cache;
function historyIndex() {
  if (!cache) {
    cache = chrome.downloads.search({
      state: 'complete', limit: 0,
      urlRegex: '^https?://([a-zA-Z0-9-]+\\.)*iwara\\.(tv|ai|moe)([:/]|$)',
      filenameRegex: '\\[[a-zA-Z0-9_-]{5,32}\\]'
    }).then(indexHistory).catch(err => { cache = undefined; throw err; });
  }
  return cache;
}
async function notify() {
  // The worker may have slept since the last page loaded. No "tabs" permission:
  // only use tab IDs, and send a refresh signal to this extension's own scripts.
  for (const {id} of await chrome.tabs.query({})) {
    if (id >= 0) chrome.tabs.sendMessage(id, {type:'refresh'}).catch(() => {});
  }
}
chrome.runtime.onMessage.addListener((request, sender, send) => {
  if (sender.id !== chrome.runtime.id || !['dates','stats'].includes(request?.type)) return;
  historyIndex().then(({latest,count}) => {
    if (request.type === 'stats') return send({count, ids: latest.size});
    const keys = Array.isArray(request.ids) ? request.ids.slice(0, 500) : [];
    send({dates: keys.filter(id => latest.has(id)).map(id => [id,latest.get(id)])});
  }).catch(() => send({error:true}));
  return true;
});
chrome.downloads.onChanged.addListener(change => {
  if (change.state?.current !== 'complete') return;
  // Query after completion: the final filename can differ from the initial one.
  chrome.downloads.search({id: change.id, state:'complete',
    urlRegex: '^https?://([a-zA-Z0-9-]+\\.)*iwara\\.(tv|ai|moe)([:/]|$)'
  }).then(rows => {
    const record = rows.length && iwaraRecord(rows[0]);
    if (!record) return;
    cache = undefined;
    clearTimeout(refresh);
    refresh = setTimeout(notify, 250);
  }).catch(() => { cache = undefined; });
});
let refresh;
chrome.downloads.onErased.addListener(() => {
  cache = undefined;
  clearTimeout(refresh);
  refresh = setTimeout(notify, 500);
});
