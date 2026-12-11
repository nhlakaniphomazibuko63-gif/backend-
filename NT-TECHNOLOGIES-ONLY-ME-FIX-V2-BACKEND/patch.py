from pathlib import Path
p=Path('/mnt/data/NT-TECHNOLOGIES-FINAL-WITH-ANALYTICS-HOTFIX2.html')
s=p.read_text()
# Presence: cache actual live flag; badge requires not hidden AND live now.
s=s.replace("const value={hidden:u.onlineStatusHidden===true,online:Object.values(sessions).some(v=>{const ms=v?.toMillis?.()||Date.parse(v)||0;return ms>=cutoff;})};", "const value={hidden:u.onlineStatusHidden===true,online:Object.values(sessions).some(v=>{const ms=v?.toMillis?.()||Date.parse(v)||0;return ms>=cutoff;}),isLive:u.liveStatus==='live'&&(!u.liveStartedAt||((Date.now()-(u.liveStartedAt?.toMillis?.()||Date.parse(u.liveStartedAt)||0))<6*60*60*1000))};")
s=s.replace("return {hidden:false,online:false};}\n  }\n  async function ntFilterHiddenPresence", "return {hidden:false,online:false,isLive:false};}\n  }\n  async function ntFilterHiddenPresence")
s=s.replace("showLiveBadge:!x.hidden};};", "showLiveBadge:!x.hidden&&x.isLive===true};};")
# Phone normalization in frontend to canonical South African number for owner check.
s=s.replace("const phone=()=>String(ctx().currentUser?.phone||ctx().currentUser?.phoneNumber||'').replace(/\\D/g,'');", "const phone=()=>{let p=String(ctx().currentUser?.phone||ctx().currentUser?.phoneNumber||'').replace(/\\D/g,'');if(p.startsWith('0'))p='27'+p.slice(1);return p;};")
# Drawer id and debug info.
s=s.replace("const drawer=document.createElement('div');drawer.id='ntProfileSideDrawer';drawer.innerHTML=", "const drawer=document.createElement('div');drawer.id='profileMenuDrawer';drawer.innerHTML=")
s=s.replace("<button class=\"ntm-menu-item\" id=\"ntOwnerInsightsMenu\" data-menu-action=\"insights\" style=\"display:none\">NT Insights - Owner Analytics <span>›</span></button>", "<button class=\"ntm-menu-item\" id=\"ntOwnerInsightsMenu\" data-menu-action=\"insights\" style=\"display:none\">NT Insights - Owner Analytics <span>›</span></button><div id=\"ntAdminDebug\" style=\"padding:8px 6px;color:#aab8c8;font-size:11px\">Admin check: checking…</div><button class=\"ntm-menu-item\" id=\"ntSettleEarningsEntry\" data-menu-action=\"settle-earnings\" style=\"display:none\">Settle Earnings <span>›</span></button>")
s=s.replace("api('/api/premium/status').then(st=>{window.NTPremiumState=st;if(st.admin){const a=drawer.querySelector('#ntAdminPanelEntry');", "api('/api/premium/status').then(st=>{window.NTPremiumState=st;const dbg=drawer.querySelector('#ntAdminDebug');if(dbg)dbg.textContent='Admin check: phone='+String(st.phone||phone())+' isAdmin='+String(!!st.admin);if(st.admin){const settle=drawer.querySelector('#ntSettleEarningsEntry');if(settle)settle.style.display='flex';const a=drawer.querySelector('#ntAdminPanelEntry');")
s=s.replace("#ntProfileSideDrawer", "#profileMenuDrawer")
s=s.replace("drawer.addEventListener('click',async e=>{if(e.target.closest('[data-drawer-close]'))", "drawer.addEventListener('click',async e=>{if(e.target.closest('[data-drawer-close]'))")
s=s.replace("if(e.target.closest('[data-admin-panel]')){closeDrawer();adminPanel();return;}const ma=e.target.closest('[data-menu-action]');", "if(e.target.closest('[data-admin-panel]')){closeDrawer();adminPanel();return;}const ma=e.target.closest('[data-menu-action]');")
s=s.replace("if(action==='insights'){if(window.NTOwnerAnalyticsOpen)", "if(action==='settle-earnings'){adminPanel();return;}if(action==='insights'){if(window.NTOwnerAnalyticsOpen)")
# Analytics explicitly mark manual settlement categories.
s=s.replace("${breakdown('Subscriptions',b.subscriptions||{})}", "${breakdown('Subscriptions · Manual Settlement - Admin Confirmed',b.subscriptions||{})}")
s=s.replace("${breakdown('Artists',b.artists||{})}", "${breakdown('Artists · Manual Settlement - Admin Confirmed',b.artists||{})}")
s=s.replace("${breakdown('LIVE rewards',b.live||{})}", "${breakdown('LIVE rewards · Manual Settlement - Admin Confirmed',b.live||{})}")
p.write_text(s)
