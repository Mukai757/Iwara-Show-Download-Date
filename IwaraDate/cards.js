(() => {
  'use strict';
  const selector = 'a.videoTeaser__thumbnail';
  const known = new Map();
  const fitted = new WeakSet();
  const sizes = new ResizeObserver(entries => {
    for (const {target} of entries) fit(target);
  });

  function videoId(link) {
    const m = /^\/video\/([a-zA-Z0-9_-]{5,32})(?:\/|$)/.exec(link.pathname);
    return m && m[1];
  }
  function fit(link) {
    const label = link.querySelector(':scope > .iwd-date');
    if (!label) return;
    const width = link.clientWidth || link.getBoundingClientRect().width;
    if (!width) return;
    // Keep room on the left for R-18 and on the right for the time/follow tags.
    const usable = Math.max(40, Math.min(.92 * width - 78, 1.08 * width - 116));
    const font = Math.min(12, Math.max(10, Math.floor((usable - 12) / 9.6)));
    label.style.setProperty('--iwd-size', font + 'px');
    label.classList.toggle('iwd-compact', width < 220 || label.offsetWidth > usable);
    label.style.setProperty('--iwd-scale', String(Math.min(1, usable / Math.max(1,label.offsetWidth))));
  }
  function paint(link, when) {
    let label = link.querySelector(':scope > .iwd-date');
    if (!when) {
      if (label) label.remove();
      if (fitted.has(link)) {
        sizes.unobserve(link);
        fitted.delete(link);
      }
      link.removeAttribute('data-iwd-anchor');
      return;
    }
    if (label && label.dataset.when === String(when)) return;
    if (!label) {
      if (getComputedStyle(link).position === 'static') link.setAttribute('data-iwd-anchor','');
      label = document.createElement('span');
      label.className = 'iwd-date';
      link.appendChild(label);
    }
    const date = new Date(when);
    const mmdd = (date.getMonth()+1) + '月' + date.getDate() + '日';
    label.dataset.when = when;
    label.textContent = '已在' + mmdd + '下载过';
    label.setAttribute('aria-label', '已在' + date.getFullYear() + '年' + mmdd + '下载过');
    if (!fitted.has(link)) { fitted.add(link); sizes.observe(link); }
    fit(link);
  }

  let generation = 0;
  let pending = false;
  function schedule() {
    if (pending || document.hidden) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; scan(); });
  }
  function scan() {
    const missing = new Set();
    for (const link of document.querySelectorAll(selector)) {
      const id = videoId(link);
      paint(link, known.get(id));
      if (id && !known.has(id)) missing.add(id);
    }
    const ids = [...missing];
    for (let i = 0; i < ids.length; i += 500) lookup(ids.slice(i,i+500));
  }
  async function lookup(ids) {
    const revision = generation;
    for (const id of ids) known.set(id, 0);
    try {
      const reply = await chrome.runtime.sendMessage({type:'dates', ids});
      if (revision !== generation) return;
      if (!reply || reply.error) throw Error('No download index');
      for (const [id,when] of reply.dates) known.set(id,Math.max(when,known.get(id)||0));
      if (reply.dates.length) schedule();
    } catch {
      if (revision === generation) for (const id of ids) if (!known.get(id)) known.delete(id);
    }
  }
  function reset() {
    generation++;
    known.clear();
    schedule();
  }
  chrome.runtime.onMessage.addListener(msg => {
    if (msg.type === 'refresh') reset();
  });
  const changes = new MutationObserver(records => {
    for (const change of records) {
      if (change.type === 'attributes' && change.target.matches(selector)) return schedule();
      for (const n of change.addedNodes) {
        if (n.nodeType === 1 && (n.matches(selector) || n.querySelector(selector))) return schedule();
      }
      if (change.target.nodeType === 1 && change.target.matches(selector) &&
          [...change.removedNodes].some(n => n.classList?.contains('iwd-date'))) return schedule();
    }
  });
  changes.observe(document.documentElement, {subtree:true,childList:true,attributes:true,attributeFilter:['href']});
  // Worker memory can be discarded. Refresh a visible page when returning to it.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reset(); });
  window.addEventListener('pageshow', e => { if (e.persisted) reset(); });
  schedule();
})();
