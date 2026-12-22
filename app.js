const $=s=>document.querySelector(s),esc=s=>String(s).replace(/[&<>"]/g,c=>`&#${c.charCodeAt(0)};`);
const money=n=>'$'+n.toLocaleString('en-US'),day=n=>{const d=new Date();d.setDate(d.getDate()+n);return d.toLocaleDateString('en-CA')};
const STAGES=['Lead','Qualified','Proposal','Negotiation','Won'],VIEWS=['dashboard','contacts','pipeline','tasks','reports'];
const VIEW_META={dashboard:['Your sales at a glance','Track pipeline health, revenue, and the next actions for your team.'],contacts:['Manage your relationships','Keep every contact and company detail close at hand.'],pipeline:['Move deals forward','See every opportunity by stage and keep momentum visible.'],tasks:['Stay on top of follow-ups','Prioritize the next steps that keep deals moving.'],reports:['Understand your performance','Review conversion trends and revenue across your pipeline.']};
const NAV_ICONS={dashboard:'<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',contacts:'<circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.5a3 3 0 0 1 0 5.8M17 14a5 5 0 0 1 3.5 4.8"/>',pipeline:'<path d="M4 5h16M4 12h16M4 19h16"/><circle cx="8" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="11" cy="19" r="1"/>',tasks:'<path d="m5 12 4 4L19 6"/><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/>',reports:'<path d="M4 19V5m0 14h16"/><path d="M8 16v-4m4 4V8m4 8v-6"/> '};
const card=([t,d])=>`<div class="c"><h3>${t}</h3><span class="m">${d}</span></div>`;
const seed=()=>[['Amara Okafor','Brightline Studio','Proposal',12000,'Maya',3],['Liam Chen','Northpeak Logistics','Negotiation',28000,'Jon',6],['Sofia Rossi','Verde Foods','Qualified',8500,'Maya',10],['Noah Patel','Cobalt Clinics','Lead',15000,'Sam',14],['Hana Bekele','Sunrise Coffee','Won',9600,'Jon',-4],['Omar Haddad','Atlas Builders','Lead',22000,'Sam',20],['Elena Novak','Pixelworks','Lost',5000,'Maya',-9]].map(([name,company,stage,value,owner,due],i)=>({id:i+1,name,company,stage,value,owner,due:day(due),email:name.split(' ')[0].toLowerCase()+'@example.com',status:stage==='Won'?'Customer':'Active',log:[[day(-7+i%5),'Intro call logged']],tasks:i<4?[{t:'Send follow-up email',d:day(i%2),done:false}]:[]}));
let data;try{data=JSON.parse(localStorage.getItem('leadloop'))}catch{}
data=data||seed();
const save=()=>{try{localStorage.setItem('leadloop',JSON.stringify(data))}catch{}};
const find=id=>data.find(d=>d.id==id),tasks=()=>data.flatMap(d=>d.tasks.map((t,i)=>({...t,i,d0:d})));
const move=(d,s)=>{if(d.stage===s)return;d.stage=s;d.log.unshift([day(0),'Moved to '+s]);if(s==='Won')d.status='Customer';save()};
const match=()=>{const q=$('#q').value.toLowerCase();return data.filter(d=>(d.name+d.company+d.owner).toLowerCase().includes(q))};
const bars=rows=>{const max=Math.max(1,...rows.map(r=>r[1]));return rows.map(([l,v,t])=>`<div>${esc(l)}: <b>${t}</b></div><div class="track"><div class="bar" style="width:${v/max*100}%"></div></div>`).join('')};
const byStage=()=>STAGES.map(s=>{const v=data.filter(d=>d.stage===s).reduce((a,d)=>a+d.value,0);return[s,v,money(v)]});
const taskList=l=>l.map(t=>`<div class="c" style="margin-bottom:.5rem"><label><input type="checkbox" data-task="${t.d0.id}:${t.i}" ${t.done?'checked':''}> ${t.done?'<s>':''}${esc(t.t)}${t.done?'</s>':''}</label> <small>${esc(t.d0.name)}, due ${t.d}</small></div>`).join('')||'<p>No tasks. Open a contact to add one.</p>';

const ls={g:k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}},s:(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
const ss={g:()=>{try{return sessionStorage.getItem('ll_in')}catch{return null}},s:v=>{try{v?sessionStorage.setItem('ll_in','1'):sessionStorage.removeItem('ll_in')}catch{}}};
const user=()=>ss.g()&&ls.g('ll_user'),enter=()=>{ss.s(1);location.hash='dashboard'};
const setSiteMenu=open=>{$('#siteMenu').classList.toggle('is-open',open);$('#siteMenuToggle').setAttribute('aria-expanded',String(open));$('#siteMenuToggle').setAttribute('aria-label',open?'Close navigation':'Open navigation')};
const setAppMenu=open=>{$('#app').classList.toggle('nav-open',open);$('#appMenuToggle').setAttribute('aria-expanded',String(open));$('#appMenuToggle').setAttribute('aria-label',open?'Close CRM navigation':'Open CRM navigation');$('#appNavBackdrop').hidden=!open};
$('#siteMenuToggle').addEventListener('click',()=>setSiteMenu(!$('#siteMenu').classList.contains('is-open')));
$('#siteMenu').addEventListener('click',e=>{if(e.target.closest('a'))setSiteMenu(false)});
$('#appMenuToggle').addEventListener('click',()=>setAppMenu(!$('#app').classList.contains('nav-open')));
$('#appNavBackdrop').addEventListener('click',()=>setAppMenu(false));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){setSiteMenu(false);setAppMenu(false)}});
function authDraw(v){const s=v==='signup';$('#auth').innerHTML=`<div class="au"><div class="aul"><a class="logo" href="#home" style="color:#fff">LeadLoop</a><h2>${s?'Start closing more deals today.':'Welcome back. Your pipeline missed you.'}</h2><p>Demo only: your details stay in this browser.</p></div><form class="aur" data-form="${v}"><h2>${s?'Create your account':'Log in'}</h2>${s?'<input name="name" placeholder="Full name" required>':''}<input name="email" type="email" placeholder="Work email" required><input name="password" type="password" placeholder="Password (8+ characters)" minlength="8" required><button class="p">${s?'Create account':'Log in'}</button><button type="button" data-demo>Continue with demo account</button><p role="alert" id="aerr"></p><small>${s?'Have an account? <a href="#login">Log in</a>':'New here? <a href="#signup">Sign up</a>'}</small></form></div>`}
function draw(){
 const v=location.hash.slice(1),authV=v==='login'||v==='signup',app=VIEWS.includes(v);
 if(app&&!user()){location.hash='signup';return}
 $('#land').hidden=app||authV;$('#auth').hidden=!authV;$('#app').hidden=!app;if(authV)return authDraw(v);if(!app)return;
 const currentUser=user();
 $('#side').innerHTML=`<a class="side-brand" href="#home"><span class="side-brand-mark">L</span><span>LeadLoop</span></a><p class="workspace-label">WORKSPACE</p><nav class="side-nav" aria-label="CRM sections">${VIEWS.map(x=>`<a href="#${x}" ${x===v?'aria-current="page"':''}><svg viewBox="0 0 24 24" aria-hidden="true">${NAV_ICONS[x]}</svg><span>${x}</span></a>`).join('')}</nav><div class="side-footer"><div class="side-user"><span class="side-avatar">${esc(currentUser.name.slice(0,1).toUpperCase())}</span><span class="side-user-copy"><b>${esc(currentUser.name)}</b><small>Workspace member</small></span></div><div class="side-actions"><button id="reset">Reset demo</button><button id="out">Log out</button></div></div>`;
 $('#appMobileAvatar').textContent=currentUser.name.slice(0,1).toUpperCase();
 $('#appMobileAvatar').setAttribute('aria-label',`Signed in as ${currentUser.name}`);
 const [title,description]=VIEW_META[v];
 $('#pageHeading').innerHTML=`<p class="view-eyebrow">LEADLOOP <span>/</span> WORKSPACE</p><h1>${title}</h1><p class="view-description">${description}</p>`;
 const list=match(),open=data.filter(d=>!['Won','Lost'].includes(d.stage)),won=data.filter(d=>d.stage==='Won').length,lost=data.filter(d=>d.stage==='Lost').length;
 let h='';
 if(v==='dashboard')h+='<div class="g">'+[['Total pipeline value',money(open.reduce((a,d)=>a+d.value,0))],['Open deals',open.length],['Win rate',won+lost?Math.round(won/(won+lost)*100)+'%':'No closed deals'],['Tasks due today',tasks().filter(t=>!t.done&&t.d===day(0)).length]].map(([a,b])=>`<div class="c"><small>${a}</small><h2>${b}</h2></div>`).join('')+`</div><div class="c" style="margin-top:1rem"><h3>Value by stage</h3>${bars(byStage())}</div><div class="c" style="margin-top:1rem"><h3>Recent activity</h3>${data.flatMap(d=>d.log.map(l=>[l[0],d.name+': '+l[1]])).sort((a,b)=>b[0].localeCompare(a[0])).slice(0,6).map(l=>`<div><small>${l[0]}</small> ${esc(l[1])}</div>`).join('')}</div>`;
 if(v==='contacts')h+=`<div class="scroll"><table><tr><th>Name</th><th>Company</th><th>Stage</th><th>Status</th><th></th></tr>${list.map(d=>`<tr><td><span class="contact-name">${esc(d.name)}</span><small class="contact-email">${esc(d.email)}</small></td><td>${esc(d.company)}</td><td><span class="stage-pill" data-stage="${esc(d.stage)}">${esc(d.stage)}</span></td><td><span class="status-pill" data-status="${esc(d.status)}">${esc(d.status)}</span></td><td><button data-open="${d.id}">View</button></td></tr>`).join('')}</table></div>`;
 if(v==='pipeline')h+='<div class="kan">'+STAGES.map(s=>`<div class="col" data-stage="${s}"><b>${s}</b>${list.filter(d=>d.stage===s).map(d=>`<div class="c" draggable="true" data-id="${d.id}"><b>${esc(d.company)}</b><div>${money(d.value)}</div><small>${esc(d.owner)}, due ${d.due}</small><br><button data-open="${d.id}">Open</button></div>`).join('')}</div>`).join('')+'</div>';
 if(v==='tasks')h+=taskList(tasks().filter(t=>list.includes(t.d0)).sort((a,b)=>a.done-b.done||a.d.localeCompare(b.d)));
 if(v==='reports'){const reach=STAGES.map((s,i)=>{const n=data.filter(d=>STAGES.indexOf(d.stage)>=i).length;return[s,n,n+' deals']});
  h+=`<div class="g"><div class="c"><h3>Stage conversion (excluding lost)</h3>${bars(reach)}</div><div class="c"><h3>Won revenue by owner</h3>${bars([...new Set(data.map(d=>d.owner))].map(o=>{const n=data.filter(d=>d.owner===o&&d.stage==='Won').reduce((a,d)=>a+d.value,0);return[o,n,money(n)]}))}</div></div>`}
 $('#view').innerHTML=h;
}
function show(html,side){const d=$('#dlg');d.className=side?'side':'';d.innerHTML='<button data-close>Close</button>'+html;if(!d.open)d.showModal()}
function drawer(id){const d=find(id),peers=data.filter(x=>x.company===d.company&&x!==d);
 show(`<h2>${esc(d.name)}</h2><p>${esc(d.company)}, ${esc(d.email)}<br>${money(d.value)}, owner ${esc(d.owner)}${peers.length?'<br>Also at this company: '+peers.map(p=>esc(p.name)).join(', '):''}</p>
 <label>Stage <select data-set="stage" data-id="${id}">${[...STAGES,'Lost'].map(s=>`<option ${s===d.stage?'selected':''}>${s}</option>`).join('')}</select></label> <label>Status <select data-set="status" data-id="${id}">${['Active','Customer','Inactive'].map(s=>`<option ${s===d.status?'selected':''}>${s}</option>`).join('')}</select></label>
 <form data-form="note" data-id="${id}"><input name="t" placeholder="Add a note" required><button>Save note</button></form>
 <form data-form="task" data-id="${id}"><input name="t" placeholder="Follow-up task" required><input name="d" type="date" value="${day(1)}" required><button>Add reminder</button></form>
 <h3>Tasks</h3>${taskList(tasks().filter(t=>t.d0===d))}<h3>Activity timeline</h3>${d.log.map(l=>`<p><small>${l[0]}</small><br>${esc(l[1])}</p>`).join('')}`,true)}

$('#mock')&&0;
$('#feat').innerHTML=[['Contact and company profiles','Details, colleagues and history in one place.'],['Drag-and-drop pipeline','Move deals between stages as they progress.'],['Tasks and reminders','See what needs a follow-up today.'],['Activity timeline','Every note and stage change, dated.'],['Sales analytics','Pipeline value, win rate and conversion.']].map(card).join('');
$('#uses').innerHTML=[['Sales','Capture a lead, qualify it, send a proposal, close.'],['Account management','Review history, set renewal reminders, grow accounts.'],['Customer support','Log an issue as a note, assign a follow-up, confirm it’s resolved.']].map(card).join('');
const plans=()=>$('#plans').innerHTML=[['Starter',15,'Contacts, pipeline and tasks'],['Growth',35,'Adds reports and integrations'],['Scale',69,'Adds permissions and priority support']].map(([n,p,d])=>`<div class="c"><h3>${n}</h3><h2>$${$('#annual').checked?Math.round(p*.8):p}<small> /user/month</small></h2><p>${d}</p><small>${$('#annual').checked?'Billed annually':'Billed monthly'}</small><p><a class="btn p" href="#dashboard">Start Free Trial</a></p></div>`).join('');
$('#annual').onchange=plans;plans();
$('#faq').innerHTML=[['Is there a free trial?','This demo opens the app right away with sample data. No card needed.'],['Where is my data kept?','In this demo, only in your browser.'],['Can I change plans?','Yes, the planned product lets you switch at any time.']].map(([q,a])=>`<details class="c"><summary>${q}</summary><p>${a}</p></details>`).join('');
$('#book').onclick=()=>show('<h2>Book a demo</h2><form data-form="demo"><input placeholder="Name" required><input type="email" placeholder="Work email" required><button class="p">Request demo</button></form>');
$('#new').onclick=()=>show(`<h2>Add lead or deal</h2><form data-form="new">${[['name','Contact name'],['company','Company'],['email','Email','email'],['value','Deal value (USD)','number'],['owner','Owner']].map(([n,l,t='text'])=>`<input name="${n}" type="${t}" min="0" placeholder="${l}" required>`).join('')}<label>Due date <input name="due" type="date" value="${day(14)}" required></label><button class="p">Add lead</button></form>`);
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.open)drawer(b.dataset.open);
 if('close' in b.dataset)$('#dlg').close();
 if(b.id==='reset'){data=seed();save();draw()}
 if('demo' in b.dataset){ls.s('ll_user',{name:'Demo User',email:'demo@leadloop.app'});enter()}
 if(b.id==='out'){ss.s(0);location.hash='login'}});
document.addEventListener('change',e=>{const el=e.target,{task,set,id}=el.dataset;
 if(task){const[a,i]=task.split(':');find(a).tasks[i].done=el.checked;save();draw();if($('#dlg').open)drawer(a)}
 if(set){set==='stage'?move(find(id),el.value):(find(id).status=el.value,save());draw();drawer(id)}});
document.addEventListener('submit',e=>{e.preventDefault();const f=e.target,{form,id}=f.dataset,x=Object.fromEntries(new FormData(f));
 if(form==='signup'||form==='login'){const acc=ls.g('ll_user'),mail=x.email.toLowerCase();
 if(form==='signup'){ls.s('ll_user',{name:x.name.trim(),email:mail});enter()}
 else if(acc&&acc.email===mail)enter();else $('#aerr').textContent='No account with that email in this browser. Sign up first or use the demo account.';return}
 if(form==='demo'){f.outerHTML='<p>This is a demo, so nothing was sent.</p>';return}
 if(form==='new'){data.push({...x,id:Date.now(),value:+x.value,stage:'Lead',status:'Active',log:[[day(0),'Lead created']],tasks:[]});save();$('#dlg').close();location.hash='pipeline';draw();return}
 const d=find(id);if(form==='note')d.log.unshift([day(0),x.t]);else d.tasks.push({t:x.t,d:x.d,done:false});save();draw();drawer(id)});
document.addEventListener('dragstart',e=>{const c=e.target.closest?.('[data-id][draggable]');if(c)e.dataTransfer.setData('text',c.dataset.id)});
document.addEventListener('dragover',e=>{if(e.target.closest?.('.col'))e.preventDefault()});
document.addEventListener('drop',e=>{const c=e.target.closest?.('.col'),d=c&&find(e.dataTransfer.getData('text'));if(d){e.preventDefault();move(d,c.dataset.stage);draw()}});
$('#q').oninput=()=>{if(!['#contacts','#pipeline','#tasks'].includes(location.hash))location.hash='contacts';draw()};
addEventListener('hashchange',()=>{setSiteMenu(false);setAppMenu(false);$('#dlg').close();draw();if(VIEWS.includes(location.hash.slice(1))||location.hash==='#home')scrollTo(0,0)});
draw();
