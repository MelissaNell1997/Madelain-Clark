/* ════ DATA ════ */
const DOCTORS=[
  {id:1,name:'Madelain Clark',spec:'Bridal Couture Consultation',color:'#93806f'},
];

const APPT_TYPES={
  consultation:{label:'Consultation',note:'First visit · R350 consultation fee',paid:true},
  followup:{label:'Follow-up',note:'Fitting or follow-up · no charge',paid:false},
  collection:{label:'Collection',note:'Collect your garment · no charge',paid:false},
};
function apptTypeLabel(t){return (APPT_TYPES[t]||APPT_TYPES.consultation).label;}
function feeText(t){return (APPT_TYPES[t]||APPT_TYPES.consultation).paid?('R'+APPOINTLY_CONFIG.CONSULTATION_FEE):'No charge (consultation already paid)';}
const TYPE_NOTES={consultation:'Your first visit. The R350 consultation fee must be paid to secure the booking.',followup:'For fittings and follow-ups. No payment needed, your consultation fee is already paid.',collection:'To collect your garment. No payment needed, your consultation fee is already paid.'};
function payOffline(){return !(typeof APPOINTLY_CONFIG!=="undefined"&&APPOINTLY_CONFIG.ONLINE_PAYMENTS);}
function selectApptType(t){S.apptType=t;const n=document.getElementById('bk-type-note');
  if(n){if(t==='consultation'&&payOffline())n.innerHTML='Online payment for consultations opens soon. To book your first consultation, please <a href="https://wa.me/'+(APPOINTLY_CONFIG.STUDIO_WHATSAPP||'27825051093')+'?text='+encodeURIComponent('Hi Madelain, I would like to book a consultation.')+'" target="_blank" rel="noopener">WhatsApp the studio</a>.';else n.textContent=TYPE_NOTES[t]||'';}
  updateBookSummary();}
const SLOTS=['09:00','09:30','10:00','10:30','11:00','11:30','12:00','12:30','13:00','13:30','14:00','14:30','15:00','15:30'];
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const DAYS=['Su','Mo','Tu','We','Th','Fr','Sa'];

let S={
  user:null,userType:'client',
  profiles:[],
  apptType:'consultation',selDepartment:DOCTORS[0],selDate:null,selSlot:null,
  calY:new Date().getFullYear(),calM:new Date().getMonth(),
  cancelId:null,
  adminScheduleDoc:1,
  adminScheduleDate:'',
  appointments:[], // loaded from Supabase on login
  taken:[],
  invoices:[],      // this client's invoices, from my_invoices()        // every booked slot (no client details), from get_taken_slots()
};

/* ════ PWA ════ */
let deferredInstallPrompt=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstallPrompt=e;});
function triggerPWAInstall(){
  if(deferredInstallPrompt){deferredInstallPrompt.prompt();}
  else{
    toast('To install: tap your browser menu → "Add to Home Screen"','info');
  }
}

/* ════ SCREEN NAV ════ */
function showScreen(id){
  document.querySelectorAll('.screen').forEach(s=>{s.classList.remove('active');s.style.display='none';});
  const el=document.getElementById('screen-'+id);
  el.classList.add('active');
  el.style.display='flex';
  if(id==='app') el.style.flexDirection='column';
}

/* ════ MODALS ════ */
function openModal(id){document.getElementById(id).classList.add('open');}
function closeModal(id){document.getElementById(id).classList.remove('open');}

/* ════ FORGOT PASSWORD ════ */
function doForgotPassword(){
  document.getElementById('forgot-pw-form').classList.remove('hidden');
  document.getElementById('forgot-pw-sent').classList.add('hidden');
  document.getElementById('forgot-pw-email').value='';
  openModal('forgot-pw-modal');
}
// doForgotPasswordSubmit() → handled by supabase.js

// googleLogin()    → handled by supabase.js
// doLogin()        → handled by supabase.js
// doRegister()     → handled by supabase.js
// logout()         → handled by supabase.js
// confirmBooking() → handled by supabase.js
// doManualBooking()→ handled by supabase.js
// adminCancelAppt()→ handled by supabase.js

/* ════ AUTH ════ */
function switchAuthTab(t){
  document.getElementById('atab-login').classList.toggle('active',t==='login');
  document.getElementById('atab-reg').classList.toggle('active',t==='register');
  document.getElementById('auth-login-form').classList.toggle('hidden',t!=='login');
  document.getElementById('auth-reg-form').classList.toggle('hidden',t!=='register');
}

// doAdminLogin() → handled by supabase.js (fetches data + starts real-time)
function loginClient(user){
  S.user=user;S.userType='client';
  document.getElementById('client-nav').classList.remove('hidden');
  document.getElementById('admin-nav').classList.add('hidden');
  document.getElementById('top-avatar').textContent=user.name.charAt(0).toUpperCase();
  document.getElementById('drawer-client').style.display='block';
  document.getElementById('drawer-admin').style.display='none';
  prefillClientForms(user);
  showScreen('app');
  renderCalendar();
  renderDepartments();
  renderDashboard();
  showTab('dashboard');
}
function prefillClientForms(u){
  const parts=u.name.split(' ');
  const fields={
    'pf-first':parts[0]||'','pf-last':parts.slice(1).join(' ')||'',
    'pf-email':u.email||'','pf-phone':u.phone||'','pf-id':u.company||'',
    'bk-name':u.name,'bk-phone':u.phone||'','bk-id':u.company||'',
  };
  for(const[id,val]of Object.entries(fields)){const el=document.getElementById(id);if(el)el.value=val;}
  document.getElementById('prof-name-disp').textContent=u.name;
  document.getElementById('prof-email-disp').textContent=u.email;
  document.getElementById('prof-pic-el').textContent=u.name.charAt(0).toUpperCase();
}
// logout() → handled by supabase.js

/* ════ TABS ════ */
/* Fill the booking form from the client's saved profile (only empty fields). */
function fillBookingFromProfile(force){
  const u=S.user;if(!u||S.userType==='admin')return;
  const map={'bk-name':u.name||'','bk-phone':u.phone||'','bk-id':u.company||''};
  for(const[id,val]of Object.entries(map)){const el=document.getElementById(id);if(el&&val&&(force||!el.value))el.value=val;}
}
function showTab(id){
  if(id==='book')fillBookingFromProfile();
  document.querySelectorAll('.tab-panel').forEach(p=>p.classList.remove('active'));
  document.getElementById('tab-'+id).classList.add('active');
  document.querySelectorAll('.tnav-btn').forEach(b=>b.classList.toggle('active',b.dataset.tab===id));
  // sync mobile drawer active state
  document.querySelectorAll('.mobile-drawer a').forEach(a=>{
    const match=a.getAttribute('onclick')&&a.getAttribute('onclick').includes("'"+id+"'");
    a.classList.toggle('active',!!match);
  });
  if(id==='my-appts') renderMyAppointments();
  if(id==='my-invoices') renderInvoices();
  if(id==='my-quotes') renderQuotes();
  if(id==='dashboard') renderDashboard();
  if(id==='admin-home') renderAdminHome();
  if(id==='admin-schedule'){setAdminDateToday();renderAdminScheduleForDate();}
  if(id==='admin-clients') renderAdminClients();
  if(id==='admin-bookings') renderAdminBookings();
}

/* ════ NOTIFICATION TOGGLE ════ */
function toggleNotifOpt(type){
  const el=document.getElementById('notif-'+type+'-opt');
  el.classList.toggle('sel');
}

/* ════ DASHBOARD ════ */
function renderDashboard(){
  if(!S.user||S.userType!=='client')return;
  const today=new Date();today.setHours(0,0,0,0);
  const mine=S.appointments.filter(a=>a.email===S.user.email);
  // Sort all by date ascending (earliest first)
  const mineAsc=[...mine].sort((a,b)=>a.date.localeCompare(b.date));
  const upcoming=mineAsc.filter(a=>new Date(a.date+'T00:00:00')>=today&&a.status!=='cancelled');
  const cancelled=mineAsc.filter(a=>a.status==='cancelled');
  const past=mineAsc.filter(a=>new Date(a.date+'T00:00:00')<today&&a.status!=='cancelled');
  document.getElementById('dash-name').textContent=S.user.name.split(' ')[0];
  document.getElementById('stat-up').textContent=upcoming.length;
  document.getElementById('stat-past').textContent=past.length;
  document.getElementById('stat-docs').textContent=mine.filter(a=>a.status!=='cancelled').length;
  const cont=document.getElementById('dash-appt-list');
  let html='';
  if(upcoming.length){
    html+=upcoming.slice(0,3).map(a=>apptCardHTML(a,false)).join('');
  }
  // Show recent cancellations on dashboard
  const recentCancels=cancelled.slice(-2).reverse();
  if(recentCancels.length){
    html+=`<div style="margin-top:14px;font-size:.8rem;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;padding:4px 2px">Recent Cancellations</div>`;
    html+=recentCancels.map(a=>apptCardHTML(a,false)).join('');
  }
  if(!html){cont.innerHTML=`<div class="empty-state"><div class="esi">📅</div><p>No upcoming appointments. <a style="color:var(--teal);cursor:pointer" onclick="showTab('book')">Book now →</a></p></div>`;return;}
  cont.innerHTML=html;
}

/* ════ DOCTORS ════ */
function renderDepartments(){
  const today=dateStr(new Date());
  document.getElementById('doc-list').innerHTML=DOCTORS.map(d=>{
    const cnt=S.appointments.filter(a=>a.departmentId===d.id&&a.date===today&&a.status!=='cancelled').length;
    const full=cnt>=SLOTS.length;
    return`<div class="doc-card ${full?'fully-booked':''} ${S.selDepartment?.id===d.id?'selected':''}" onclick="${full?'':('selectDepartment('+d.id+')')}" data-did="${d.id}">
      <div class="doc-avatar" style="background:${d.color}">${d.name.charAt(4)}</div>
      <div class="doc-info"><h4>${d.name}</h4><p>${d.spec}</p></div>
      <span class="chip ${full?'chip-red':'chip-green'}">${full?'Fully Booked':'Available'}</span>
    </div>`;
  }).join('');
}
function selectDepartment(id){
  S.selDepartment=DOCTORS.find(d=>d.id===id);
  document.querySelectorAll('.doc-card').forEach(c=>c.classList.toggle('selected',parseInt(c.dataset.did)===id));
  renderSlots();
}

/* ════ CALENDAR ════ */
function renderCalendar(){
  document.getElementById('cal-label').textContent=MONTHS[S.calM]+' '+S.calY;
  const first=new Date(S.calY,S.calM,1).getDay();
  const total=new Date(S.calY,S.calM+1,0).getDate();
  const today=new Date();today.setHours(0,0,0,0);
  let html=DAYS.map(d=>`<div class="cal-dn">${d}</div>`).join('');
  for(let i=0;i<first;i++) html+='<div class="cal-d empty"></div>';
  for(let d=1;d<=total;d++){
    const dt=new Date(S.calY,S.calM,d);
    const ds=dateStr(dt);
    const isPast=dt<today,isWE=dt.getDay()===0||dt.getDay()===6,isTod=dt.getTime()===today.getTime(),isSel=ds===S.selDate;
    const dim=isPast||isWE;
    html+=`<div class="cal-d ${dim?'dim':''} ${isTod&&!isSel?'today':''} ${isSel?'sel':''}" ${!dim?`onclick="selectDate('${ds}')"`:''} >${d}</div>`;
  }
  document.getElementById('cal-grid').innerHTML=html;
}
function changeMonth(dir){
  S.calM+=dir;
  if(S.calM<0){S.calM=11;S.calY--;}
  if(S.calM>11){S.calM=0;S.calY++;}
  renderCalendar();
}
function selectDate(ds){S.selDate=ds;renderCalendar();renderSlots();}

/* ════ SLOTS ════ */
function renderSlots(){
  const hint=document.getElementById('slot-hint');
  const grid=document.getElementById('slots-grid');
  if(!S.selDepartment||!S.selDate){hint.textContent='Choose a date first.';grid.innerHTML='';updateBookSummary();return;}
  hint.textContent=`Available times on ${fmtDate(S.selDate)}`;
  const taken=S.appointments.filter(a=>a.departmentId===S.selDepartment.id&&a.date===S.selDate&&a.status!=='cancelled').map(a=>a.slot)
    .concat((S.taken||[]).filter(a=>a.date===S.selDate).map(a=>a.slot));
  // Grey out slots that have already passed today
  // Studio time (South Africa), whatever the client's device clock or time zone says
  const za=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Johannesburg',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).reduce((o,p)=>(o[p.type]=p.value,o),{});
  const todayStr=`${za.year}-${za.month}-${za.day}`;
  const isToday=(S.selDate===todayStr);
  const currentMins=(+za.hour)*60+(+za.minute);
  grid.innerHTML=SLOTS.map(t=>{
    const isTaken=taken.includes(t),isSel=t===S.selSlot;
    let isPastTime=false;
    if(isToday){const[h,m]=t.split(':').map(Number);if(h*60+m<=currentMins)isPastTime=true;}
    const isDisabled=isTaken||isPastTime;
    let cls=isDisabled?(isPastTime&&!isTaken?'past-time':'taken'):(isSel?'sel':'free');
    return`<div class="slot-btn ${cls}" onclick="${isDisabled?'':(`selectSlot('${t}')`)}">` +
           `${t}${isTaken?'<br><small>Booked</small>':isPastTime?'<br><small>Passed</small>':''}</div>`;
  }).join('');
  updateBookSummary();
}
function selectSlot(t){S.selSlot=t;renderSlots();}
function updateBookSummary(){
  const el=document.getElementById('book-summary');
  if(S.selDepartment&&S.selDate&&S.selSlot){
    el.style.display='block';
    el.innerHTML=`<strong>Appointment:</strong> ${apptTypeLabel(S.apptType)} with ${S.selDepartment.name}<br><strong>Date:</strong> ${fmtDate(S.selDate)}<br><strong>Time:</strong> ${S.selSlot}<br><strong>Fee:</strong> ${feeText(S.apptType)}`;
  } else el.style.display='none';
}

// confirmBooking() → handled by supabase.js

/* ════ MY APPOINTMENTS ════ */
function renderMyAppointments(){
  const list=document.getElementById('my-appt-list');
  // Sort from 1st of month to last (ascending by date = earliest first)
  const mine=S.appointments.filter(a=>a.email===S.user?.email).sort((a,b)=>a.date.localeCompare(b.date));
  if(!mine.length){list.innerHTML=`<div class="empty-state"><div class="esi">📋</div><p>No appointments yet. <a style="color:var(--teal);cursor:pointer" onclick="showTab('book')">Book one →</a></p></div>`;return;}
  list.innerHTML=mine.map(a=>apptCardHTML(a,true)).join('');
}
function apptCardHTML(a,showActions){
  const d=new Date(a.date+'T00:00:00');
  const today=new Date();today.setHours(0,0,0,0);
  const isPast=d<today,isCancelled=a.status==='cancelled';
  // Greyed-out styling: cancelled always grey, past also greyed
  const cardClass=isCancelled?'cancelled':isPast?'past':'';
  return`<div class="appt-card ${cardClass}">
    <div class="appt-date-box"><div class="aday">${d.getDate()}</div><div class="amon">${MONTHS[d.getMonth()].slice(0,3)}</div></div>
    <div class="appt-info">
      <h4>${apptTypeLabel(a.apptType)} &mdash; ${a.slot}${isCancelled?' <span style="color:#e55;font-size:.8rem;font-weight:600">(Cancelled)</span>':''}</h4>
      <p>${a.reason||apptTypeLabel(a.apptType)} &nbsp;|&nbsp; ${a.phone}</p>
    </div>
    <div class="appt-acts">
      <span class="chip ${isCancelled?'chip-red':isPast?'chip-gold':'chip-green'}">${isCancelled?'Cancelled':isPast?'Completed':'Confirmed'}</span>
      ${a.paymentStatus==='paid'?'<span class="chip chip-green">Paid</span>':''}
      ${showActions&&!isPast&&!isCancelled?`<button class="btn btn-warn btn-sm" onclick="openRescheduleCancel('${a.id}')">Reschedule / Cancel</button>`:''}
      ${!isPast&&!isCancelled?`<button class="btn btn-outline btn-sm cal-link" onclick="downloadIcsById('${a.id}')">Add to calendar</button>`:''}
    </div>
  </div>`;
}

/* ════ RESCHEDULE / CANCEL ════ */
function openRescheduleCancel(id){
  S.cancelId=id;
  // Pre-fill current date in reschedule picker
  const appt=S.appointments.find(a=>String(a.id)===String(id));
  if(appt){
    const dateEl=document.getElementById('rsch-date');
    if(dateEl) dateEl.value=appt.date;
    // Set min date to today
    const today=dateStr(new Date());
    if(dateEl) dateEl.min=today;
  }
  openModal('reschedule-modal');
}

async function doCancel(){
  const appt=S.appointments.find(a=>String(a.id)===String(S.cancelId));
  if(!appt){toast('Appointment not found','error');return;}

  // Update in Supabase
  if(typeof _supa!=='undefined'){
    const {error}=await _supa.from('bookings').update({status:'cancelled'}).eq('id',appt.id);
    if(error){ toast('Could not cancel: '+error.message,'error'); return; }
  }

  appt.status='cancelled';
  closeModal('reschedule-modal');

  // Send email notification
  if(typeof _sendBookingEmail==='function') await _sendBookingEmail(appt,'cancel');
  

  toast('Appointment cancelled.','info');
  renderMyAppointments();
  renderDashboard();
}

async function doReschedule(){
  const appt=S.appointments.find(a=>String(a.id)===String(S.cancelId));
  const newDate=document.getElementById('rsch-date').value;
  const newSlot=document.getElementById('rsch-slot').value;
  if(!newDate||!newSlot){toast('Please select a new date and time','error');return;}
  if(!appt) return;

  // Check slot not already taken
  const taken=S.appointments.filter(a=>
    a.departmentId===appt.departmentId &&
    a.date===newDate &&
    a.slot===newSlot &&
    a.status!=='cancelled' &&
    a.id!==appt.id
  );
  const takenOther=(S.taken||[]).some(t=>t.date===newDate&&t.slot===newSlot&&String(t.id)!==String(appt.id));
  if(taken.length||takenOther){toast('That time slot is already taken. Please choose another.','error');return;}

  // Update in Supabase
  if(typeof _supa!=='undefined'){
    const {error}=await _supa.from('bookings').update({date:newDate,slot:newSlot,status:'confirmed'}).eq('id',appt.id);
    if(error){ toast('Could not reschedule: '+error.message,'error'); return; }
  }

  appt.date=newDate;
  appt.slot=newSlot;
  appt.status='confirmed';
  closeModal('reschedule-modal');

  // Send email notification
  if(typeof _sendBookingEmail==='function') await _sendBookingEmail(appt,'reschedule');
  

  toast('Appointment rescheduled ✓','success');
  renderMyAppointments();
  renderDashboard();
}

/* ════ PROFILE ════ */
async function saveProfile(){
  const first=document.getElementById('pf-first').value.trim();
  const last=document.getElementById('pf-last').value.trim();
  if(!first){toast('First name required','error');return;}
  const email=document.getElementById('pf-email').value.trim();
  const phone=document.getElementById('pf-phone').value.trim();
  const ev=(document.getElementById('pf-id')||{value:''}).value.trim();
  if(typeof saveProfileSupabase==='function'){const ok=await saveProfileSupabase(first,last,email,phone,ev);if(!ok)return;}
  S.user.name=(first+' '+last).trim();
  S.user.phone=phone;S.user.company=ev;
  document.getElementById('prof-name-disp').textContent=S.user.name;
  document.getElementById('dash-name').textContent=first;
  if(typeof showAvatar==='function')showAvatar(S.user.avatar_url,S.user.name);
  fillBookingFromProfile(true);
  toast('Profile saved ✓','success');
}
function handlePicUpload(e){
  const file=e.target.files[0];if(!file)return;
  e.target.value='';
  if(typeof handlePicUploadSupabase==='function'){handlePicUploadSupabase(file);return;}
  const reader=new FileReader();
  reader.onload=ev=>{const src=ev.target.result;document.getElementById('prof-pic-el').innerHTML=`<img src="${src}"/>`;};
  reader.readAsDataURL(file);
}

/* ════ ADMIN HOME ════ */
function renderAdminHome(){
  const today=dateStr(new Date());
  const todayAppts=S.appointments.filter(a=>a.date===today);
  const todayCancel=todayAppts.filter(a=>a.status==='cancelled').length;
  document.getElementById('adm-stat-today').textContent=todayAppts.length;
  document.getElementById('adm-stat-all').textContent=S.appointments.length;
  document.getElementById('adm-stat-cancel').textContent=todayCancel;
  document.getElementById('adm-stat-clients').textContent = S.profiles && S.profiles.length ? S.profiles.length : [...new Set(S.appointments.filter(a=>a.email).map(a=>a.email))].length;
  // Availability bar
  const bar=document.getElementById('avail-bar');
  bar.innerHTML=DOCTORS.map(d=>{
    const taken=S.appointments.filter(a=>a.departmentId===d.id&&a.date===today&&a.status!=='cancelled').map(a=>a.slot);
    const free=SLOTS.filter(s=>!taken.includes(s)).length;
    const slotsHtml=SLOTS.slice(0,6).map(s=>`<span class="avail-slot ${taken.includes(s)?'taken':''}">${s}</span>`).join('')+'…';
    return`<div class="avail-card" onclick="showTab('admin-schedule')">
      <h4>${d.name}</h4>
      <p>${d.spec} &nbsp;·&nbsp; <strong>${free}/${SLOTS.length}</strong> slots free</p>
      <div class="avail-mini-slots">${slotsHtml}</div>
    </div>`;
  }).join('');
}

/* ════ ADMIN SCHEDULE ════ */
function setAdminDateToday(){
  document.getElementById('adm-date-picker').value=dateStr(new Date());
  S.adminScheduleDate=dateStr(new Date());
  S.adminScheduleDoc=DOCTORS[0].id;
  renderAdminScheduleForDate();
}
function renderAdminScheduleForDate(){
  const dateVal=document.getElementById('adm-date-picker').value||dateStr(new Date());
  S.adminScheduleDate=dateVal;
  // Doc tabs
  document.getElementById('adm-doc-tabs').innerHTML=DOCTORS.map(d=>{
    const cnt=S.appointments.filter(a=>a.departmentId===d.id&&a.date===dateVal&&a.status!=='cancelled').length;
    return`<button class="adt ${d.id===S.adminScheduleDoc?'active':''}" onclick="selectAdminScheduleDoc(${d.id})">
      ${d.name}<span class="day-count-badge">${cnt}</span>
    </button>`;
  }).join('');
  renderAdminScheduleTable(dateVal,S.adminScheduleDoc);
}
function selectAdminScheduleDoc(id){
  S.adminScheduleDoc=id;
  renderAdminScheduleForDate();
}
function renderAdminScheduleTable(dateVal,docId){
  const takenMap={};
  S.appointments.filter(a=>a.departmentId===docId&&a.date===dateVal).forEach(a=>takenMap[a.slot]=a);
  const now=new Date();
  const todayStr=dateStr(now);
  const isToday=(dateVal===todayStr);
  const isPastDate=dateVal<todayStr;
  const currentMins=now.getHours()*60+now.getMinutes();
  let n=0;
  document.getElementById('adm-schedule-body').innerHTML=SLOTS.map(t=>{
    const a=takenMap[t];
    // Check if this time slot has passed (for today) or date is past
    let slotPast=isPastDate;
    if(isToday&&!slotPast){const[h,m]=t.split(':').map(Number);if(h*60+m<=currentMins)slotPast=true;}
    if(a){
      n++;
      const company=a.company||'—';
      const isCancelled=a.status==='cancelled';
      const rowStyle=isCancelled?'opacity:.5;background:rgba(220,50,50,.06);'
                    :slotPast?'opacity:.55;background:rgba(0,0,0,.1);':'';
      const srcBadge=a.source==='phone'
        ?'<span class="chip chip-gold">&#128222; Phone</span>'
        :'<span class="chip chip-navy">&#127760; Online</span>';
      const statusBadge=isCancelled
        ?'<span class="chip chip-red">Cancelled</span>'
        :slotPast
          ?'<span class="chip chip-gold">Completed</span>'
          :'<span class="chip chip-green">Confirmed</span>';
      const cancelBtn=!isCancelled&&!slotPast
        ?`<button class="btn btn-danger btn-sm" onclick="adminCancelAppt('${a.id}')">Cancel</button>`
        :'';
      return`<tr style="${rowStyle}">
        <td><span class="row-num">${n}</span></td>
        <td><strong>${t}</strong></td>
        <td>${a.name}</td>
        <td>${a.phone}</td>
        <td>${company}</td>
        <td>${srcBadge}</td>
      <td>${apptTypeLabel(a.apptType)}${a.paymentStatus==='unpaid'?' <span class="chip chip-warn">Unpaid</span>':a.paymentStatus==='paid'?' <span class="chip chip-green">Paid</span>':''}</td>
        <td>${statusBadge}</td>
        <td>${cancelBtn}</td>
      </tr>`;
    }
    // Empty slot — grey out if past
    const emptyStyle=slotPast?'opacity:.4;':'';
    return`<tr style="${emptyStyle}"><td></td><td>${t}</td><td colspan="7" style="color:var(--muted2);font-size:.78rem">${slotPast?'— Passed —':'— Available —'}</td></tr>`;
  }).join('');
}

/* ════ ADMIN BOOKINGS ════ */
function renderAdminBookings(){
  const filterDate=document.getElementById('adm-book-date').value;
  const todayStr=dateStr(new Date());
  let list;
  if(filterDate){
    // Specific date selected — show all bookings for that date
    list=S.appointments.filter(a=>a.date===filterDate);
  } else {
    // No filter — only show today and future (hide all past dates)
    list=S.appointments.filter(a=>a.date>=todayStr);
  }
  list=[...list].sort((a,b)=>a.date.localeCompare(b.date)||a.slot.localeCompare(b.slot));
  document.getElementById('adm-bookings-body').innerHTML=list.map((a,i)=>{
    const company=a.company||'—';
    const isCancelled=a.status==='cancelled';
    const rowStyle=isCancelled?'opacity:.5;background:rgba(220,50,50,.06);':'';
    const srcBadge=a.source==='phone'
      ?'<span class="chip chip-gold">&#128222; Phone</span>'
      :'<span class="chip chip-navy">&#127760; Online</span>';
    const statusBadge=isCancelled
      ?'<span class="chip chip-red">Cancelled</span>'
      :'<span class="chip chip-green">Confirmed</span>';
    const cancelBtn=!isCancelled
      ?`<button class="btn btn-danger btn-sm" onclick="adminCancelAppt('${a.id}')">Cancel</button>`
      :'';
    return`<tr style="${rowStyle}">
      <td><span class="row-num">${i+1}</span></td>
      <td>${fmtDate(a.date)}</td>
      <td>${a.slot}</td>
      <td>${a.name}</td>
      <td>${a.phone}</td>
      <td>${company}</td>
      <td>${srcBadge}</td>
      <td>${apptTypeLabel(a.apptType)}${a.paymentStatus==='unpaid'?' <span class="chip chip-warn">Unpaid</span>':a.paymentStatus==='paid'?' <span class="chip chip-green">Paid</span>':''}</td>
      <td>${statusBadge}</td>
      <td>${cancelBtn}</td>
    </tr>`;
  }).join('')||'<tr><td colspan="10" style="text-align:center;color:var(--muted);padding:20px">No upcoming bookings found</td></tr>';
}

/* ════ ADMIN BOOKINGS — HISTORY ════ */
function showAllBookingsIncPast(){
  // Temporarily show ALL bookings including past ones
  const todayStr=dateStr(new Date());
  const list=[...S.appointments].sort((a,b)=>a.date.localeCompare(b.date)||a.slot.localeCompare(b.slot));
  document.getElementById('adm-bookings-body').innerHTML=list.map((a,i)=>{
    const company=a.company||'—';
    const isPast=a.date<todayStr;
    const isCancelled=a.status==='cancelled';
    const rowStyle=isCancelled?'opacity:.5;background:rgba(220,50,50,.06);'
                  :isPast?'opacity:.45;background:rgba(0,0,0,.12);':'';
    const srcBadge=a.source==='phone'
      ?'<span class="chip chip-gold">&#128222; Phone</span>'
      :'<span class="chip chip-navy">&#127760; Online</span>';
    const statusBadge=isCancelled
      ?'<span class="chip chip-red">Cancelled</span>'
      :isPast
        ?'<span class="chip chip-gold">Completed</span>'
        :'<span class="chip chip-green">Confirmed</span>';
    const cancelBtn=!isCancelled&&!isPast
      ?`<button class="btn btn-danger btn-sm" onclick="adminCancelAppt('${a.id}')">Cancel</button>`
      :'';
    return`<tr style="${rowStyle}">
      <td><span class="row-num">${i+1}</span></td>
      <td>${fmtDate(a.date)}</td>
      <td>${a.slot}</td>
      <td>${a.name}</td>
      <td>${a.phone}</td>
      <td>${company}</td>
      <td>${srcBadge}</td>
      <td>${apptTypeLabel(a.apptType)}${a.paymentStatus==='unpaid'?' <span class="chip chip-warn">Unpaid</span>':a.paymentStatus==='paid'?' <span class="chip chip-green">Paid</span>':''}</td>
      <td>${statusBadge}</td>
      <td>${cancelBtn}</td>
    </tr>`;
  }).join('')||'<tr><td colspan="10" style="text-align:center;color:var(--muted);padding:20px">No bookings found</td></tr>';
}

/* ════ ADMIN CLIENTS ════ */
function renderAdminClients(){
  // Merge registered profiles (from Supabase auth) with booking data
  const profiles = S.profiles || [];
  // Also collect any clients that appear only in bookings (e.g. phone bookings with no account)
  const bookingEmails = [...new Set(S.appointments.filter(a=>a.email).map(a=>a.email))];
  const profileEmails = profiles.map(p=>p.email);
  // Emails in bookings but not in profiles (phone-in clients)
  const extraEmails = bookingEmails.filter(em=>em && !profileEmails.includes(em));

  let rows = '';

  // Registered clients from profiles table
  profiles.forEach(p=>{
    const appts = S.appointments.filter(a=>a.email===p.email);
    const sources = [...new Set(appts.map(x=>x.source))];
    const srcBadges = appts.length
      ? sources.map(s=>s==='phone'
          ?'<span class="chip chip-gold">&#128222; Phone</span>'
          :'<span class="chip chip-navy">&#127760; Online</span>').join(' ')
      : '<span class="chip chip-navy">&#127760; Registered</span>';
    rows += `<tr>
      <td><strong>${p.full_name||p.email}</strong></td>
      <td>${p.phone||'—'}</td>
      <td>${p.email||'—'}</td>
      <td>${p.company||'—'}</td>
      <td>${srcBadges}</td>
      <td>${appts.length}</td>
    </tr>`;
  });

  // Phone-in clients not in profiles
  extraEmails.forEach(em=>{
    const appts = S.appointments.filter(a=>a.email===em);
    const a = appts[0];
    const sources = [...new Set(appts.map(x=>x.source))];
    const srcBadges = sources.map(s=>s==='phone'
      ?'<span class="chip chip-gold">&#128222; Phone</span>'
      :'<span class="chip chip-navy">&#127760; Online</span>').join(' ');
    rows += `<tr>
      <td><strong>${a.name}</strong></td>
      <td>${a.phone||'—'}</td>
      <td>${em||'—'}</td>
      <td>${a.company||'—'}</td>
      <td>${srcBadges}</td>
      <td>${appts.length}</td>
    </tr>`;
  });

  document.getElementById('adm-clients-body').innerHTML =
    rows || '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:20px">No clients yet</td></tr>';
}

// adminCancelAppt() → handled by supabase.js

/* ════ ADMIN MANUAL BOOKING ════ */
function initManualBookModal(){
  const today=dateStr(new Date());
  const dateEl=document.getElementById('mb-date');
  dateEl.value=today;
  dateEl.min=today;
  // Re-render slots when date or member changes
  dateEl.onchange=renderManualSlots;
  
  renderManualSlots();
}

function renderManualSlots(){
  const dateVal=document.getElementById('mb-date').value||dateStr(new Date());
  const memberId=1;
  const todayStr=dateStr(new Date());
  const isToday=dateVal===todayStr;
  const now=new Date();
  const currentMins=now.getHours()*60+now.getMinutes();
  // Get taken slots for this member+date
  const taken=S.appointments
    .filter(a=>a.departmentId===memberId&&a.date===dateVal&&a.status!=='cancelled')
    .map(a=>a.slot);
  const sel=document.getElementById('mb-slot');
  sel.innerHTML=SLOTS.map(t=>{
    const isTaken=taken.includes(t);
    let isPast=false;
    if(isToday){const[h,m]=t.split(':').map(Number);if(h*60+m<=currentMins)isPast=true;}
    let label=t;
    let disabled='';
    let style='';
    if(isTaken){label=t+' — Booked';disabled='disabled';style='color:#e55;';}
    else if(isPast){label=t+' — Passed';disabled='disabled';style='color:#888;text-decoration:line-through;';}
    return`<option value="${t}" ${disabled} style="${style}">${label}</option>`;
  }).join('');
  // Auto-select first available slot
  const firstAvail=sel.querySelector('option:not([disabled])');
  if(firstAvail) firstAvail.selected=true;
}
// doManualBooking() → handled by supabase.js

/* ════ HAMBURGER / DRAWER ════ */
function toggleDrawer(){
  const btn=document.getElementById('hamburger-btn');
  const drawer=document.getElementById('mobile-drawer');
  btn.classList.toggle('open');
  drawer.classList.toggle('open');
}
function drawerNav(tab){
  // close drawer
  document.getElementById('hamburger-btn').classList.remove('open');
  document.getElementById('mobile-drawer').classList.remove('open');
  // update active drawer links
  document.querySelectorAll('.mobile-drawer a').forEach(a=>a.classList.remove('active'));
  showTab(tab);
}
// Close drawer when clicking outside
document.addEventListener('click',function(e){
  const drawer=document.getElementById('mobile-drawer');
  const btn=document.getElementById('hamburger-btn');
  if(drawer&&btn&&!drawer.contains(e.target)&&!btn.contains(e.target)){
    drawer.classList.remove('open');
    btn.classList.remove('open');
  }
});

/* ════ UTILS ════ */
function dateStr(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function fmtDate(ds){const[y,m,d]=ds.split('-');return`${parseInt(d)} ${MONTHS[parseInt(m)-1]} ${y}`;}

/* ════ GOOGLE CALENDAR HELPER ════ */
function buildGoogleCalendarUrl(booking) {
  // Parse date and slot e.g. "2026-05-15" and "09:00"
  const [y, mo, d] = booking.date.split('-').map(Number);
  const [h, min]   = booking.slot.split(':').map(Number);

  // Start datetime
  const start = new Date(y, mo - 1, d, h, min, 0);
  // End datetime — 1 hour later
  const end   = new Date(start.getTime() + 60 * 60 * 1000);

  function toGCal(dt) {
    const pad = n => String(n).padStart(2, '0');
    return `${dt.getFullYear()}${pad(dt.getMonth()+1)}${pad(dt.getDate())}T${pad(dt.getHours())}${pad(dt.getMinutes())}00`;
  }

  const title   = encodeURIComponent(apptTypeLabel(booking.appointment_type||booking.apptType)+' with Madelain Clark');
  const details = encodeURIComponent(
    `Time: ${booking.slot}\n` +
    `Notes: ${booking.reason || 'Bridal consultation'}\n\n` +
    `📍 408 Kingsway Rd, eManzimtoti, 4126\n📞 +27 82 505 1093`
  );
  const location = encodeURIComponent('408 Kingsway Rd, eManzimtoti, 4126, South Africa');
  const dates    = `${toGCal(start)}/${toGCal(end)}`;

  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${dates}&details=${details}&location=${location}&trp=false&sprop=&sprop=name:`;
}

/* Calendar file (.ics) with a 1-hour reminder: opens straight into the
   phone's calendar on iPhone and Android, and in Outlook / Apple Calendar. */
function _bkStart(booking){
  const [y,m,d]=String(booking.date).split('-').map(Number);
  const [hh,mm]=String(booking.slot||'09:00').split(':').map(Number);
  return {y,m,d,hh,mm};
}
function buildIcs(booking){
  const t=_bkStart(booking),pad=n=>String(n).padStart(2,'0');
  const startLocal=`${t.y}${pad(t.m)}${pad(t.d)}T${pad(t.hh)}${pad(t.mm)}00`;
  const endDt=new Date(t.y,t.m-1,t.d,t.hh+1,t.mm);
  const endLocal=`${endDt.getFullYear()}${pad(endDt.getMonth()+1)}${pad(endDt.getDate())}T${pad(endDt.getHours())}${pad(endDt.getMinutes())}00`;
  const now=new Date(),stamp=`${now.getUTCFullYear()}${pad(now.getUTCMonth()+1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}00Z`;
  const esc=v=>String(v||'').replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');
  const title=apptTypeLabel(booking.appointment_type||booking.apptType)+' with Madelain Clark';
  const desc=`Your ${apptTypeLabel(booking.appointment_type||booking.apptType).toLowerCase()} at Madelain Clark Bridal Couture.\nTime: ${booking.slot}\n${booking.reason?'Notes: '+booking.reason+'\n':''}\nQuestions or need to reschedule? WhatsApp +27 82 505 1093`;
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Madelain Clark//Appointly//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH',
    'BEGIN:VTIMEZONE','TZID:Africa/Johannesburg','BEGIN:STANDARD','DTSTART:19700101T000000','TZOFFSETFROM:+0200','TZOFFSETTO:+0200','TZNAME:SAST','END:STANDARD','END:VTIMEZONE',
    'BEGIN:VEVENT',`UID:mc-${booking.id||(booking.date+'-'+booking.slot)}@madelainclark`,`DTSTAMP:${stamp}`,
    `DTSTART;TZID=Africa/Johannesburg:${startLocal}`,`DTEND;TZID=Africa/Johannesburg:${endLocal}`,
    `SUMMARY:${esc(title)}`,`DESCRIPTION:${esc(desc)}`,`LOCATION:${esc('Madelain Clark, 408 Kingsway Rd, eManzimtoti, 4126, South Africa')}`,
    'BEGIN:VALARM','ACTION:DISPLAY',`DESCRIPTION:${esc(title+' in 1 hour')}`,'TRIGGER:-PT1H','END:VALARM',
    'BEGIN:VALARM','ACTION:DISPLAY',`DESCRIPTION:${esc(title+' tomorrow')}`,'TRIGGER:-P1D','END:VALARM',
    'END:VEVENT','END:VCALENDAR'].join('\r\n');
}
function downloadIcs(booking){
  const blob=new Blob([buildIcs(booking)],{type:'text/calendar;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='Madelain-Clark-appointment-'+booking.date+'.ics';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),4000);
}
function downloadIcsById(id){
  const b=(S.appointments||[]).find(x=>String(x.id)===String(id));
  if(b)downloadIcs(b);
}

function showCalendarPrompt(booking) {
  const existing = document.getElementById('gcal-prompt');
  if (existing) existing.remove();
  window._lastBooking = booking;
  const gurl = buildGoogleCalendarUrl(booking);
  const div = document.createElement('div');
  div.id = 'gcal-prompt';
  div.className = 'cal-prompt';
  div.innerHTML = `
    <div class="cal-prompt-kicker">Booking confirmed</div>
    <h4>${apptTypeLabel(booking.appointment_type||booking.apptType)}</h4>
    <p class="cal-prompt-when">${fmtDate(booking.date)} &nbsp;·&nbsp; ${booking.slot}</p>
    <p class="cal-prompt-sub">Save it to your phone's calendar. You'll get a reminder the day before and 1 hour before.</p>
    <button class="cal-prompt-main" onclick="downloadIcs(window._lastBooking)">Save to my calendar</button>
    <a class="cal-prompt-alt" href="${gurl}" target="_blank" rel="noopener">or add to Google Calendar</a>
    <button class="cal-prompt-close" onclick="document.getElementById('gcal-prompt').remove()">Close</button>`;
  document.body.appendChild(div);
}
function toast(msg,type='info'){
  const t=document.createElement('div');
  t.className=`toast ${type}`;
  const icon=type==='success'?'✓':type==='error'?'✕':type==='warn'?'⚠':'ℹ';
  t.innerHTML=`<span>${icon}</span> ${msg}`;
  document.getElementById('toasts').appendChild(t);
  setTimeout(()=>t.remove(),4800);
}
function togglePw(id,btn){
  const el=document.getElementById(id);
  const show=el.type==='password';
  el.type=show?'text':'password';
  btn.textContent=show?'\uD83D\uDE48':'\uD83D\uDC41';
}

/* manifest fetch removed */
/* ════ PAYMENT (consultation fee) ════ */
/* One payment window for: consultation fee, 50% quote deposit, invoice balance */
function openPayment(ctx){
  if(!ctx){const b=S.pendingBooking;ctx={kind:'consultation',amount:APPOINTLY_CONFIG.CONSULTATION_FEE,
    summary:b?`<strong>Consultation</strong> on ${fmtDate(b.date)} at ${b.slot}`:'',sub:'Your consultation is booked once payment is received'};}
  S.payCtx=ctx;
  document.getElementById('pay-summary').innerHTML=ctx.summary||'';
  document.getElementById('pay-sub').textContent=ctx.sub||'';
  document.getElementById('pay-amount').textContent=R_(ctx.amount).replace(/\.00$/,'');
  openModal('payment-modal');
}
function cancelPayment(){S.pendingBooking=null;S.payCtx=null;closeModal('payment-modal');}

/* ════ MY INVOICES (created automatically after a paid consultation) ════ */
const R_=n=>{const v=Number(n||0),p=Math.abs(v).toFixed(2).split('.');return (v<0?'-':'')+'R'+p[0].replace(/\B(?=(\d{3})+(?!\d))/g,' ')+'.'+p[1]};
function invNo(i){return 'INV '+(i.prefix||'')+i.invoice_no;}
function escH(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function renderInvoices(){
  const el=document.getElementById('my-inv-list');if(!el)return;
  const L=S.invoices||[];
  if(!L.length){el.innerHTML=`<div class="empty-state"><div class="esi">🧾</div><p>No invoices yet. Your invoice appears here as soon as your consultation fee or deposit is paid.</p></div>`;return;}
  el.innerHTML=L.map(i=>{const bal=Number(i.amount)-Number(i.paid);return `<div class="appt-card">
    <div class="appt-date-box"><div class="aday">${new Date(i.invoice_date+'T00:00:00').getDate()}</div><div class="amon">${MONTHS[new Date(i.invoice_date+'T00:00:00').getMonth()].slice(0,3)}</div></div>
    <div class="appt-info"><h4>${escH(invNo(i))} &mdash; ${escH(i.description)}</h4><p>${bal<=0?'Tax invoice':'Pro forma invoice'} · ${escH(i.line||'')}</p></div>
    <div class="appt-acts"><strong style="font-size:1.05rem">${R_(i.amount)}</strong><span class="chip ${bal<=0?'chip-green':'chip-warn'}">${bal<=0?'Paid · Tax invoice':(i.sent?'Balance due '+R_(bal):'Balance due when your dress is ready')}</span>${bal>0&&i.sent?`<button class="btn btn-teal btn-sm" onclick="payBalance('${escH(i.id)}')">Pay balance now</button>`:''}
    <button class="btn btn-outline btn-sm" onclick="openInvoice('${escH(i.id)}')">View</button><button class="btn btn-teal btn-sm" onclick="downloadInvoice('${escH(i.id)}')">⬇ Download</button></div></div>`}).join('');
}
let _invOpen=null;
function downloadInvoice(id){
  if(id)openInvoice(id);const i=(S.invoices||[]).find(x=>String(x.id)===String(id||_invOpen));if(!i)return;
  const t=document.title;document.title='Madelain Clark '+invNo(i).replace(/\s+/g,' ');
  toast('Choose "Save as PDF" to keep a copy of your invoice');
  setTimeout(()=>{try{window.print()}finally{setTimeout(()=>{document.title=t},500)}},300);
}
function setInvPay(fn,label){const b=document.getElementById('inv-pay');if(!b)return;if(fn){b.style.display='';b.textContent=label;b.onclick=()=>{closeModal('invoice-modal');fn()}}else b.style.display='none'}
/* EFT details: shown on quotations and pro forma invoices only (never on a tax invoice) */
function eftHTML(ref){ref=S.custCode||ref;const b=S.bank;if(!b||!(b.bank_name&&b.account_no))return '';
  const rows=[['Account name',b.account_name],['Bank',b.bank_name],['Account no',b.account_no],['Branch code',b.branch_code],['Reference',ref]].filter(r=>r[1]);
  return `<div class="inv-sec inv-eft"><div class="inv-lbl">Prefer to pay by EFT?</div><div class="eft-grid">${rows.map(r=>`<div><span>${r[0]}</span>${escH(r[1])}</div>`).join('')}</div><p>Please use the reference above so Madelain can match your payment.</p></div>`;}
function openInvoice(id){_invOpen=id;
  const i=(S.invoices||[]).find(x=>String(x.id)===String(id));if(!i)return;
  const bal=Number(i.amount)-Number(i.paid);
  const BIZ=i;document.getElementById('inv-paper').innerHTML=`
    <div class="inv-head"><div class="inv-brand">${escH(BIZ.business_name||'Madelain Clark')}</div><div class="inv-tag">Bridal Couture</div>
      <div class="inv-small">408 Kingsway Rd, eManzimtoti, 4126 &nbsp;·&nbsp; ${escH(BIZ.business_phone||'+27 82 505 1093')} &nbsp;·&nbsp; ${escH(BIZ.business_email||'madelainclark@gmail.com')}</div></div>
    <div class="inv-top"><div class="inv-bill"><span>Billed to</span><strong>${escH(i.client_name)}</strong></div>
      <div class="inv-meta"><div class="inv-title">${bal<=0?'Tax Invoice':'Pro Forma Invoice'}</div><div><span>No.</span> ${escH(invNo(i))}</div><div><span>Date</span> ${fmtDate(i.invoice_date)}</div></div></div>
    ${i.description||i.notes?`<div class="inv-sec"><div class="inv-lbl">The design</div>${i.description?`<div class="inv-dt">${escH(i.description)}</div>`:""}${i.notes?`<p>${escH(i.notes)}</p>`:""}</div>`:""}
    <table class="inv-table"><thead><tr><th>Description</th><th>Amount</th></tr></thead>
      <tbody>${(i.lines&&i.lines.length?i.lines:[{d:i.line||i.description,q:1,p:i.amount}]).map(l=>`<tr><td>${escH(l.d)}${+l.q!==1?' × '+l.q:''}</td><td>${R_(l.q*l.p)}</td></tr>`).join('')}</tbody></table>
    <div class="inv-tot"><div><span>Total</span><span>${R_(i.amount)}</span></div>${Number(i.paid)>0?`<div class="pd"><span>Paid</span><span>– ${R_(i.paid)}</span></div>`:''}<div class="inv-bal"><span>${bal<=0?'Paid in full':'Balance due'}</span><span>${R_(bal)}</span></div></div>
    ${bal>0?eftHTML(invNo(i)):''}
    <div class="inv-thanks">Thank you<span>Madelain Clark</span></div>`;
  {const bb=Number(i.amount)-Number(i.paid);setInvPay(bb>0&&i.sent?()=>payBalance(i.id):null,'Pay balance '+R_(bb))}
  openModal('invoice-modal');
}


/* ════ MY QUOTES (50% deposit paid online) ════ */
function quoteNo(q){return 'QUO '+(q.prefix||'')+q.quote_no;}
function renderQuotes(){
  const el=document.getElementById('my-quote-list');if(!el)return;
  const L=S.quotes||[];
  if(!L.length){el.innerHTML=`<div class="empty-state"><div class="esi">📝</div><p>No quotes yet. After your consultation, Madelain's quote for your dress will appear here.</p></div>`;return;}
  el.innerHTML=L.map(q=>{const dep=q.total*q.deposit_pct/100,done=!!q.invoice_id;return `<div class="appt-card">
    <div class="appt-date-box"><div class="aday">${new Date(q.quote_date+'T00:00:00').getDate()}</div><div class="amon">${MONTHS[new Date(q.quote_date+'T00:00:00').getMonth()].slice(0,3)}</div></div>
    <div class="appt-info"><h4>${escH(quoteNo(q))} &mdash; ${escH(q.description)}</h4><p>Total ${R_(q.total)}${q.deposit_pct?' · '+q.deposit_pct+'% deposit '+R_(dep):''}</p></div>
    <div class="appt-acts"><span class="chip ${done?'chip-green':'chip-warn'}">${done?'Deposit paid · order confirmed':(q.deposit_pct?'Deposit due':'Waiting')}</span>
    <button class="btn btn-outline btn-sm" onclick="openQuote('${escH(q.id)}')">View</button>${!done&&q.deposit_pct?`<button class="btn btn-teal btn-sm" onclick="payDeposit('${escH(q.id)}')">Pay ${q.deposit_pct}% deposit</button>`:''}</div></div>`}).join('');
}
function openQuote(id){
  const q=(S.quotes||[]).find(x=>String(x.id)===String(id));if(!q)return;_invOpen=null;
  const BIZ=q;document.getElementById('inv-paper').innerHTML=`
    <div class="inv-head"><div class="inv-brand">${escH(BIZ.business_name||'Madelain Clark')}</div><div class="inv-tag">Bridal Couture</div>
      <div class="inv-small">408 Kingsway Rd, eManzimtoti, 4126 &nbsp;·&nbsp; ${escH(BIZ.business_phone||'+27 82 505 1093')} &nbsp;·&nbsp; ${escH(BIZ.business_email||'madelainclark@gmail.com')}</div></div>
    <div class="inv-top"><div class="inv-bill"><span>Prepared for</span><strong>${escH(q.client_name)}</strong></div>
      <div class="inv-meta"><div class="inv-title">Quotation</div><div><span>No.</span> ${escH(quoteNo(q))}</div><div><span>Date</span> ${fmtDate(q.quote_date)}</div></div></div>
    ${q.description||q.notes?`<div class="inv-sec"><div class="inv-lbl">The design</div>${q.description?`<div class="inv-dt">${escH(q.description)}</div>`:""}${q.notes?`<p>${escH(q.notes)}</p>`:""}</div>`:""}
    <table class="inv-table"><thead><tr><th>Description</th><th>Amount</th></tr></thead>
      <tbody>${(q.lines||[]).map(l=>`<tr><td>${escH(l.d)}${+l.q!==1?' × '+l.q:''}</td><td>${R_(l.q*l.p)}</td></tr>`).join('')}</tbody></table>
    <div class="inv-tot"><div><span>Quote total</span><span>${R_(q.total)}</span></div>${q.deposit_pct?`<div class="inv-bal"><span>${q.invoice_id?'Deposit paid':q.deposit_pct+'% deposit to confirm'}</span><span>${R_(q.total*q.deposit_pct/100)}</span></div>`:''}</div>
    ${eftHTML(quoteNo(q))}
    <div class="inv-thanks">Thank you<span>Madelain Clark</span></div>`;
  setInvPay(!q.invoice_id&&q.deposit_pct?()=>payDeposit(q.id):null,'Pay '+q.deposit_pct+'% deposit · '+R_(q.total*q.deposit_pct/100));
  openModal('invoice-modal');
}
function payDeposit(id){
  const q=(S.quotes||[]).find(x=>String(x.id)===String(id));if(!q)return;
  openPayment({kind:'deposit',id:q.id,amount:Math.round(q.total*q.deposit_pct)/100,
    summary:`<strong>${q.deposit_pct}% deposit</strong> for ${escH(q.description)} (${escH(quoteNo(q))})`,
    sub:'Your order is confirmed as soon as the deposit is paid'});
}
function payBalance(id){
  const i=(S.invoices||[]).find(x=>String(x.id)===String(id));if(!i)return;
  openPayment({kind:'balance',id:i.id,amount:Number(i.amount)-Number(i.paid),
    summary:`<strong>Balance</strong> for ${escH(i.description)} (${escH(invNo(i))})`,
    sub:'Your tax invoice is sent as soon as the balance is paid'});
}
