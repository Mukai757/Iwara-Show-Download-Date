'use strict';
chrome.runtime.sendMessage({type:'stats'}).then(data => {
  if (!data || data.error) throw Error();
  for (const key of ['ids','count']) document.getElementById(key).textContent = data[key].toLocaleString('zh-CN');
  document.getElementById('note').textContent = '缩略图显示最近一次完成下载的本地日期。已打开的旧页面请刷新一次。';
}).catch(() => { document.getElementById('note').textContent = '未能读取 Chrome 下载记录，请重新加载扩展。'; });
