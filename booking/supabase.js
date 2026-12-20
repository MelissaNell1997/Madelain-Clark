/* ═══════════════════════════════════════════════════════════════
   supabase.js  —  Madelain Clark · Appointly
   Keys and the studio admin email live in config.js
   ═══════════════════════════════════════════════════════════════ */

const SUPABASE_URL  = APPOINTLY_CONFIG.SUPABASE_URL;
const SUPABASE_ANON = APPOINTLY_CONFIG.SUPABASE_ANON_KEY;
const SITE_URL          = window.location.origin + window.location.pathname;

// ────────────────────────────────────────────────────────────────

const _supa = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON);

/* ── Loading overlay helpers ── */



/* ═══════════════════════════════════════════════════════════════
   REAL-TIME SUBSCRIPTION — keeps admin portal live
   ═══════════════════════════════════════════════════════════════ */
let _realtimeChannel = null;

function _startRealtimeBookings() {
  if (_realtimeChannel) return; // already subscribed
  _realtimeChannel = _supa
    .channel('public:bookings')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' },
      async function(payload) {
        console.log('[Realtime] Booking event:', payload.eventType, payload.new);
        // Re-fetch all bookings to keep state consistent
        await loadBookings();
        // Refresh whichever admin view is currently active
        if (S.userType === 'admin') {
          renderAdminHome();
          renderAdminScheduleForDate();
          renderAdminBookings();
          renderAdminClients();
        }
        if (S.userType === 'client') {
          renderDashboard();
          renderMyAppointments();
          renderSlots();
        }
        // Show live notifications
        if (S.userType === 'admin') {
          const b = payload.new;
          const old = payload.old || {};
          if ((payload.eventType === 'INSERT' && b.status !== 'pending_payment') ||
              (payload.eventType === 'UPDATE' && b.status === 'confirmed' && b.payment_status === 'paid' && old.status === 'pending_payment')) {
            toast('🔔 New booking: ' + (b.name || '') + ' — ' + (b.department_name || '') + ' at ' + (b.slot || ''), 'info');
          } else if (payload.eventType === 'UPDATE' && b.status === 'cancelled') {
            toast('❌ Cancelled: ' + (b.name || '') + ' — ' + (b.department_name || '') + ' at ' + (b.slot || ''), 'warn');
          }
        }
      }
    )
    .subscribe();
}

let _adminBookingPoll = null;

function _stopRealtimeBookings() {
  if (_realtimeChannel) {
    _supa.removeChannel(_realtimeChannel);
    _realtimeChannel = null;
  }
}

function _startAdminPolling() {
  if (_adminBookingPoll) return;
  _adminBookingPoll = setInterval(async () => {
    if (S.userType !== 'admin') return;
    await loadBookings();
    renderAdminHome();
    renderAdminScheduleForDate();
    renderAdminBookings();
    renderAdminClients();
  }, 8000);
}

function _stopAdminPolling() {
  if (_adminBookingPoll) {
    clearInterval(_adminBookingPoll);
    _adminBookingPoll = null;
  }
}

/* ═══════════════════════════════════════════════════════════════
   REAL-TIME SUBSCRIPTION — profiles (clients tab)
   ═══════════════════════════════════════════════════════════════ */
let _realtimeProfilesChannel = null;

function _startRealtimeProfiles() {
  if (_realtimeProfilesChannel) return;
  _realtimeProfilesChannel = _supa
    .channel('public:client_profiles')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'client_profiles' },
      async function() {
        await loadProfiles();
        if (S.userType === 'admin') {
          renderAdminClients();
          const el = document.getElementById('adm-stat-clients');
          if (el) el.textContent = S.profiles ? S.profiles.length : 0;
        }
      }
    )
    .subscribe();
}

function _stopRealtimeProfiles() {
  if (_realtimeProfilesChannel) {
    _supa.removeChannel(_realtimeProfilesChannel);
    _realtimeProfilesChannel = null;
  }
}

/* ═══════════════════════════════════════════════════════════════
   INACTIVITY TIMER — auto-logout after 30 minutes of no activity
   ═══════════════════════════════════════════════════════════════ */
const INACTIVITY_LIMIT = 30 * 60 * 1000;
const WARNING_BEFORE   = 60 * 1000;
let _inactivityTimer;
let _warningTimer;

function _resetInactivityTimer() {
  if (!S.user) return;
  clearTimeout(_inactivityTimer);
  clearTimeout(_warningTimer);
  _warningTimer = setTimeout(() => {
    if (!S.user) return;
    toast('⚠ You will be logged out in 1 minute due to inactivity.', 'warn');
  }, INACTIVITY_LIMIT - WARNING_BEFORE);
  _inactivityTimer = setTimeout(async () => {
    if (!S.user) return;
    toast('You have been logged out due to 30 minutes of inactivity.', 'warn');
    await logout();
  }, INACTIVITY_LIMIT);
}

function _startActivityListeners() {
  ['mousemove','mousedown','keydown','touchstart','scroll','click'].forEach(evt => {
    document.addEventListener(evt, _resetInactivityTimer, { passive: true });
  });
}

function _stopActivityListeners() {
  ['mousemove','mousedown','keydown','touchstart','scroll','click'].forEach(evt => {
    document.removeEventListener(evt, _resetInactivityTimer);
  });
  clearTimeout(_inactivityTimer);
  clearTimeout(_warningTimer);
}

/* ═══════════════════════════════════════════════════════════════
   HELPER — upsert profile row (Google OAuth + email/password)
   ═══════════════════════════════════════════════════════════════ */
async function _upsertProfile(user, extra) {
  extra = extra || {};
  const md = user.user_metadata || {};
  // Keep what the client already saved (photo, name, phone, event date); only fill gaps.
  const ex = await _supa.from('client_profiles').select('*').eq('id', user.id).maybeSingle();
  const cur = (ex && ex.data) || {};
  const profile = {
    id         : user.id,
    email      : user.email,
    full_name  : cur.full_name  || md.full_name || md.name || extra.full_name || user.email,
    phone      : cur.phone      || md.phone   || extra.phone   || '',
    company    : cur.company    || md.company || extra.company || '',
    avatar_url : cur.avatar_url || md.avatar_url || md.picture || '',
    provider   : cur.provider   || (user.app_metadata && user.app_metadata.provider) || 'email',
    updated_at : new Date().toISOString(),
  };
  const { error } = await _supa.from('client_profiles').upsert(profile, { onConflict: 'id' });
  if (error) console.error('Profile upsert error:', error.message);
  return profile;
}

/* Show the saved photo everywhere (or the first letter when there is none). */
function showAvatar(url, name) {
  const ids = ['prof-pic-el', 'top-avatar'];
  ids.forEach(function (id) {
    const el = document.getElementById(id); if (!el) return;
    if (url) el.innerHTML = '<img src="' + url + '" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%"/>';
    else el.textContent = (name || '?').charAt(0).toUpperCase();
  });
}

/* Save profile edits to the database (name, phone, event date, email). */
async function saveProfileSupabase(first, last, email, phone, eventDate) {
  const r = await _supa.auth.getUser(); const user = r.data.user;
  if (!user) return false;
  const upd = { full_name: (first + ' ' + last).trim(), phone: phone, company: eventDate, updated_at: new Date().toISOString() };
  const { error } = await _supa.from('client_profiles').update(upd).eq('id', user.id);
  if (error) { toast('Could not save your profile: ' + error.message, 'error'); return false; }
  if (email && email.toLowerCase() !== (user.email || '').toLowerCase()) {
    const e2 = await _supa.auth.updateUser({ email: email });
    if (e2.error) toast(e2.error.message, 'error');
    else toast('Check both email inboxes to confirm your new email address', 'success');
  }
  return true;
}

/* ═══════════════════════════════════════════════════════════════
   AUTH STATE LISTENER
   ═══════════════════════════════════════════════════════════════ */
_supa.auth.onAuthStateChange(async function(event, session) {
  if (event === 'SIGNED_IN' && session) {
    const u = session.user;
    // If admin is already logged in, don't override with client view
    if (S.userType === 'admin') return;
    const profile = await _upsertProfile(u);
    await loadBookings();
    loginClient({
      name    : profile.full_name || profile.email,
      email   : profile.email,
      phone   : profile.phone,
      company : profile.company,
    });
    if (S.user) S.user.avatar_url = profile.avatar_url;
    showAvatar(profile.avatar_url, profile.full_name || profile.email);
    _startActivityListeners();
    _resetInactivityTimer();
    _startRealtimeBookings();
    if (window.location.hash.indexOf('access_token') !== -1) {
      history.replaceState(null, '', window.location.pathname);
    }
  }
  if (event === 'SIGNED_OUT') {
    _stopActivityListeners();
    _stopRealtimeBookings();
    _stopRealtimeProfiles();
    S.user     = null;
    S.userType = 'client';
    showScreen('landing');
  }
});

/* ═══════════════════════════════════════════════════════════════
   PAGE LOAD — restore existing session
   ═══════════════════════════════════════════════════════════════ */
window.addEventListener('load', async function() {
  const result = await _supa.auth.getSession();
  const session = result.data.session;
  if (session) {
    const u = session.user;
    // Restore admin session if this is the admin email
    if (u.email === ADMIN_EMAIL) {
      await loadBookings();
      await loadProfiles();
      S.user     = { name: 'Madelain', email: ADMIN_EMAIL };
      S.userType = 'admin';
      document.getElementById('client-nav').classList.add('hidden');
      document.getElementById('admin-nav').classList.remove('hidden');
      document.getElementById('top-avatar').textContent = 'M';
      document.getElementById('drawer-client').style.display = 'none';
      document.getElementById('drawer-admin').style.display  = 'block';
      showScreen('app');
      renderAdminHome();
      showTab('admin-home');
      _startRealtimeBookings();
      _startRealtimeProfiles();
      _startAdminPolling();
      _startActivityListeners();
      _resetInactivityTimer();
      return;
    }
    const profile = await _upsertProfile(u);
    await loadBookings();
    loginClient({
      name    : profile.full_name || profile.email,
      email   : profile.email,
      phone   : profile.phone,
      company : profile.company,
    });
    if (S.user) S.user.avatar_url = profile.avatar_url;
    showAvatar(profile.avatar_url, profile.full_name || profile.email);
    _startActivityListeners();
    _resetInactivityTimer();
    _startRealtimeBookings();
    _handlePaymentReturn();
    if (window.location.hash.indexOf('access_token') !== -1) {
      history.replaceState(null, '', window.location.pathname);
    }
  }
});

window.addEventListener('focus', async function() {
  if (S.userType === 'admin') {
    await loadBookings();
    renderAdminHome();
    renderAdminScheduleForDate();
    renderAdminBookings();
    renderAdminClients();
  }
});



/* ═══════════════════════════════════════════════════════════════
   REGISTER
   ═══════════════════════════════════════════════════════════════ */
async function doRegister() {
  const first    = document.getElementById('rg-first').value.trim();
  const last     = document.getElementById('rg-last').value.trim();
  const email    = document.getElementById('rg-email').value.trim();
  const phone    = document.getElementById('rg-phone').value.trim();
  const company  = document.getElementById('rg-company').value.trim();
  const password = document.getElementById('rg-pass').value;

  if (!first || !email || !phone || !password) {
    toast('Please fill in all required fields', 'error');
    return;
  }

  const result = await _supa.auth.signUp({
    email    : email,
    password : password,
    options  : { data: { full_name: first + ' ' + last, phone: phone, company: company } },
  });

  if (result.error) { toast(result.error.message, 'error'); return; }

  if (result.data.user) {
    await _upsertProfile(result.data.user, { full_name: first + ' ' + last, phone: phone, company: company });
  }

  toast('Account created! Check your email to confirm ✓', 'success');
}

/* ═══════════════════════════════════════════════════════════════
   SIGN IN (email + password)
   ═══════════════════════════════════════════════════════════════ */
async function doLogin() {
  const email    = document.getElementById('li-email').value.trim();
  const password = document.getElementById('li-pass').value;

  if (!email || !password) { toast('Please enter your email and password', 'error'); return; }

  // Login uses Supabase rate limiting — no captcha needed here

  const result = await _supa.auth.signInWithPassword({ email: email, password: password });
  if (result.error) { toast(result.error.message, 'error'); return; }
}

/* ═══════════════════════════════════════════════════════════════
   GOOGLE OAUTH
   ═══════════════════════════════════════════════════════════════ */
/* Google sign-in through Google's own button (ID token), so Google's
   screen names Madelain Clark's site instead of the supabase.co address.
   Falls back to the normal redirect if Google's script can't load. */
let _gNonce = null;
async function _sha256hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}
async function initGoogleButton() {
  const cid = APPOINTLY_CONFIG.GOOGLE_CLIENT_ID;
  const holder = document.getElementById('google-gsi');
  if (!cid || !holder || !(window.google && google.accounts && google.accounts.id)) return false;
  _gNonce = Array.from(crypto.getRandomValues(new Uint8Array(16))).map(b => b.toString(16).padStart(2, '0')).join('');
  google.accounts.id.initialize({
    client_id: cid,
    nonce: await _sha256hex(_gNonce),
    use_fedcm_for_prompt: true,
    callback: async function (resp) {
      const r = await _supa.auth.signInWithIdToken({ provider: 'google', token: resp.credential, nonce: _gNonce });
      if (r.error) { toast(r.error.message, 'error'); initGoogleButton(); }
    },
  });
  holder.innerHTML = '';
  google.accounts.id.renderButton(holder, {
    theme: 'outline', size: 'large', shape: 'rectangular', text: 'continue_with',
    logo_alignment: 'center', width: Math.min(holder.offsetWidth || 340, 400),
  });
  holder.classList.remove('hidden');
  document.getElementById('google-btn').classList.add('hidden');
  return true;
}
window.addEventListener('load', function () {
  if (typeof APPOINTLY_CONFIG !== 'undefined' && APPOINTLY_CONFIG.GOOGLE_LOGIN) {
    let tries = 0;
    (function waitGsi() {
      initGoogleButton().then(function (ok) { if (!ok && ++tries < 20) setTimeout(waitGsi, 250); });
    })();
  }
});

async function googleLogin() {
  const result = await _supa.auth.signInWithOAuth({
    provider : 'google',
    options  : { redirectTo: SITE_URL },
  });
  if (result.error) toast(result.error.message, 'error');
}

/* ═══════════════════════════════════════════════════════════════
   FORGOT PASSWORD
   ═══════════════════════════════════════════════════════════════ */
async function doForgotPasswordSubmit() {
  const email = document.getElementById('forgot-pw-email').value.trim();
  if (!email) { toast('Please enter your email address', 'error'); return; }

  const result = await _supa.auth.resetPasswordForEmail(email, {
    redirectTo: SITE_URL + '?reset=true',
  });

  if (result.error) { toast(result.error.message, 'error'); return; }

  document.getElementById('forgot-pw-sent-email').textContent = email;
  document.getElementById('forgot-pw-form').classList.add('hidden');
  document.getElementById('forgot-pw-sent').classList.remove('hidden');
}

/* ═══════════════════════════════════════════════════════════════
   LOGOUT
   ═══════════════════════════════════════════════════════════════ */
async function logout() {
  try {
    _stopActivityListeners();
    _stopRealtimeBookings();
    _stopRealtimeProfiles();
    _stopAdminPolling();
    await _supa.auth.signOut();
  } catch(e) {
    console.error('Logout error:', e.message);
  }
  // Always clear state and go to landing regardless of errors
  S.user          = null;
  S.userType      = 'client';
  S.selDepartment = DOCTORS[0];
  S.selDate       = null;
  S.selSlot       = null;
  S.appointments  = [];
  S.profiles      = [];
  showScreen('landing');
}


/* ═══════════════════════════════════════════════════════════════
   PROFILE PHOTO — upload to Supabase Storage (bucket: avatars)
   ═══════════════════════════════════════════════════════════════ */
async function uploadProfilePhoto(file) {
  const userResult = await _supa.auth.getUser();
  const user = userResult.data.user;
  if (!user) { toast('Please sign in first', 'error'); return null; }
  if (file.size > 5 * 1024 * 1024) { toast('Please choose a photo smaller than 5 MB', 'error'); return null; }
  const ext  = (file.name.split('.').pop() || 'jpg').toLowerCase();
  const path = `${user.id}.${ext}`;
  const { error: upErr } = await _supa.storage
    .from('avatars')
    .upload(path, file, { upsert: true, contentType: file.type });
  if (upErr) {
    console.warn('Storage upload error:', upErr.message);
    toast('Your photo could not be saved, please try again', 'error');
    return null;
  }
  const { data } = _supa.storage.from('avatars').getPublicUrl(path);
  const publicUrl = data.publicUrl + '?t=' + Date.now();
  const { error: dbErr } = await _supa.from('client_profiles')
    .update({ avatar_url: publicUrl, updated_at: new Date().toISOString() })
    .eq('id', user.id);
  if (dbErr) { toast('Your photo could not be saved, please try again', 'error'); return null; }
  if (S.user) S.user.avatar_url = publicUrl;
  return publicUrl;
}

async function handlePicUploadSupabase(file) {
  const reader = new FileReader();
  reader.onload = ev => {
    const src = ev.target.result;
    const circle = `<img src="${src}" style="width:100%;height:100%;object-fit:cover;border-radius:50%"/>`;
    document.getElementById('prof-pic-el').innerHTML = circle;
    document.getElementById('top-avatar').innerHTML  = circle;
  };
  reader.readAsDataURL(file);
  const url = await uploadProfilePhoto(file);
  if (url) {
    showAvatar(url);
    toast('Profile photo saved ✓', 'success');
  } else {
    showAvatar(S.user && S.user.avatar_url, S.user && S.user.name);
  }
}

/* ═══════════════════════════════════════════════════════════════
   BOOKING CONFIRMATIONS — intentionally switched off for now.
   Melissa will decide how confirmations should work; hook them in here.
   ═══════════════════════════════════════════════════════════════ */
async function _sendBookingEmail(appt, type) { /* not set up yet */ }

/* ═══════════════════════════════════════════════════════════════
   SAVE BOOKING (client portal)
   ═══════════════════════════════════════════════════════════════ */
/* If the client typed details the profile doesn't have yet, keep them for next time. */
async function _rememberBookingDetails(name, phone, eventDate) {
  if (!S.user || S.userType === 'admin') return;
  const upd = {};
  if (phone && !S.user.phone) { upd.phone = phone; S.user.phone = phone; }
  if (eventDate && !S.user.company) { upd.company = eventDate; S.user.company = eventDate; }
  if (!Object.keys(upd).length) return;
  const r = await _supa.auth.getUser(); if (!r.data.user) return;
  upd.updated_at = new Date().toISOString();
  await _supa.from('client_profiles').update(upd).eq('id', r.data.user.id);
  const pf = { 'pf-phone': S.user.phone, 'pf-id': S.user.company };
  for (const k in pf) { const el = document.getElementById(k); if (el && pf[k] && !el.value) el.value = pf[k]; }
}

async function confirmBooking() {
  if (!S.selDate)       { toast('Please select a date', 'error'); return; }
  if (!S.selSlot)       { toast('Please select a time slot', 'error'); return; }

  const name  = document.getElementById('bk-name').value.trim();
  const phone = document.getElementById('bk-phone').value.trim();
  if (!name || !phone) { toast('Please fill in your name and phone number', 'error'); return; }
  _rememberBookingDetails(name, phone, document.getElementById('bk-id').value);

  const booking = {
    department_id   : S.selDepartment.id,
    department_name : S.selDepartment.name,
    date            : S.selDate,
    slot            : S.selSlot,
    name            : name,
    phone           : phone,
    email           : S.user.email,
    company         : document.getElementById('bk-id').value,
    reason          : document.getElementById('bk-reason').value,
    source          : 'online',
    status          : 'confirmed',
    appointment_type: S.apptType,
    payment_status  : 'not_required',
  };

  // Consultations must be paid first: show only the Pay Now block, nothing is booked yet.
  if (APPT_TYPES[S.apptType].paid && payOffline()) {
    toast('Online payment opens soon. Please WhatsApp the studio on +27 82 505 1093 to book your consultation.', 'info');
    window.open('https://wa.me/' + (APPOINTLY_CONFIG.STUDIO_WHATSAPP || '27825051093') + '?text=' + encodeURIComponent('Hi Madelain, I would like to book a consultation on ' + fmtDate(S.selDate) + ' at ' + S.selSlot + '.'), '_blank', 'noopener');
    return;
  }
  if (APPT_TYPES[S.apptType].paid) {
    S.pendingBooking = booking;
    openPayment();
    return;
  }
  await _saveClientBooking(booking);
}

async function loadQuotes() {
  _supa.rpc('my_customer_code').then(function(r){ if (!r.error && r.data) { S.custCode = r.data; var el = document.getElementById('pf-code'); if (el) el.textContent = r.data; } });
  _supa.rpc('studio_bank_details').then(function(b){ if (!b.error && b.data && b.data.length) S.bank = b.data[0]; });
  const r = await _supa.rpc('my_quotes');
  if (r.error) { console.warn('my_quotes:', r.error.message); return; }
  S.quotes = r.data || [];
  if (typeof renderQuotes === 'function') renderQuotes();
}
async function loadInvoices() {
  const r = await _supa.rpc('my_invoices');
  if (r.error) { console.warn('my_invoices:', r.error.message); return; }
  S.invoices = r.data || [];
  if (typeof renderInvoices === 'function') renderInvoices();
}

async function _saveClientBooking(booking) {
  const userResult = await _supa.auth.getUser();
  if (userResult.data.user) booking.user_id = userResult.data.user.id;

  const result = await _supa.from('bookings').insert(booking).select().single();
  if (result.error) { toast('Booking failed: ' + result.error.message, 'error'); return; }

  const saved = _mapBooking(Object.assign({}, booking, result.data));
  S.appointments.push(saved);

  toast(apptTypeLabel(booking.appointment_type) + (booking.payment_status === 'paid' ? ' paid and booked ✓' : ' booked ✓'), 'success');
  if (typeof showCalendarPrompt === 'function') {
    setTimeout(function() { showCalendarPrompt(booking); }, 1800);
  }

  S.selSlot = null;
  renderSlots();
  renderDashboard();
  renderDepartments();
  setTimeout(function() { showTab('my-appts'); }, 1600);
  return saved;
}

/* ═══════════════════════════════════════════════════════════════
   LOAD BOOKINGS FROM SUPABASE
   ═══════════════════════════════════════════════════════════════ */
function _mapBooking(b) {
  return {
    id             : b.id,
    departmentId   : b.department_id,
    departmentName : b.department_name,
    date           : b.date,
    slot           : b.slot,
    name           : b.name,
    phone          : b.phone,
    email          : b.email,
    company        : b.company || '',
    reason         : b.reason || '',
    source         : b.source || 'online',
    status         : b.status || 'confirmed',
    apptType       : b.appointment_type || 'consultation',
    paymentStatus  : b.payment_status || 'not_required',
    user_id        : b.user_id || null,
  };
}

/* ═══ ONLINE PAYMENTS (iKhokha iK Pay, through the "ikhokha" Edge Function) ═══
   The browser never sees the iKhokha secret. The function creates the payment link,
   and only the function marks things paid (after asking iKhokha for the status). */
async function _payFn(payload) {
  const sess = (await _supa.auth.getSession()).data.session;
  const res = await fetch(SUPABASE_URL + '/functions/v1/ikhokha', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON,
               Authorization: 'Bearer ' + (sess ? sess.access_token : SUPABASE_ANON) },
    body: JSON.stringify(payload),
  });
  let data = {};
  try { data = await res.json(); } catch (e) {}
  if (!res.ok) throw new Error(data.error || 'Payment could not be started. Please try again.');
  return data;
}

async function startPayment() {
  const ctx = S.payCtx || { kind: 'consultation' };
  if (payOffline()) {
    toast('Online payment opens soon. Please WhatsApp the studio on +27 82 505 1093.', 'info');
    return;
  }
  const btn = document.querySelector('#payment-modal .btn-teal');
  if (btn) { btn.disabled = true; btn.textContent = 'Opening secure payment…'; }
  let heldId = null;
  try {
    let payload;
    if (ctx.kind === 'consultation') {
      const booking = S.pendingBooking;
      if (!booking) throw new Error('Please choose your date and time again.');
      const u = (await _supa.auth.getUser()).data.user;
      if (u) booking.user_id = u.id;
      // Holds the slot for 30 minutes while the client pays
      const ins = await _supa.from('bookings').insert(booking).select().single();
      if (ins.error) throw new Error(/duplicate|taken|unique/i.test(ins.error.message)
        ? 'Sorry, that time was just taken. Please choose another slot.' : ins.error.message);
      heldId = ins.data.id;
      payload = { action: 'create', kind: 'consultation', booking_id: heldId };
    } else if (ctx.kind === 'deposit') {
      payload = { action: 'create', kind: 'deposit', quote_id: ctx.id };
    } else {
      payload = { action: 'create', kind: 'balance', invoice_id: ctx.id };
    }
    const res = await _payFn(payload);
    try { sessionStorage.setItem('mc-pay-kind', ctx.kind); } catch (e) {}
    window.location.href = res.url;      // iKhokha's secure payment page
  } catch (err) {
    if (heldId) { await _supa.from('bookings').update({ status: 'cancelled' }).eq('id', heldId).eq('status', 'pending_payment'); }
    toast(err.message, 'error');
    if (btn) { btn.disabled = false; btn.textContent = 'Pay Now'; }
    if (typeof loadTakenSlots === 'function') loadTakenSlots();
  }
}

/* Back from iKhokha: ?pay=success|failed|cancelled&pid=<payment id> */
async function _handlePaymentReturn() {
  const q = new URLSearchParams(window.location.search);
  const state = q.get('pay'), pid = q.get('pid');
  if (!state) return;
  history.replaceState(null, '', window.location.pathname);
  let kind = 'consultation';
  try { kind = sessionStorage.getItem('mc-pay-kind') || kind; sessionStorage.removeItem('mc-pay-kind'); } catch (e) {}
  if (state !== 'success') {
    if (pid) { try { await _payFn({ action: 'check', payment_id: pid }); } catch (e) {} }
    toast(state === 'cancelled' ? 'Payment cancelled. Nothing was charged.' : 'The payment did not go through. Please try again.', 'error');
    await loadBookings(); if (typeof loadTakenSlots === 'function') loadTakenSlots();
    return;
  }
  toast('Confirming your payment…', 'info');
  let result = null;
  for (let i = 0; i < 8 && pid; i++) {
    try { result = await _payFn({ action: 'check', payment_id: pid }); } catch (e) { result = null; }
    if (result && result.status === 'paid') break;
    await new Promise(function(r) { setTimeout(r, 2500); });
  }
  await loadBookings(); await loadInvoices(); await loadQuotes();
  if (typeof renderDashboard === 'function') renderDashboard();
  if (!result || result.status !== 'paid') {
    toast('We are still waiting for iKhokha to confirm your payment. It will show here shortly.', 'info');
    return;
  }
  kind = result.kind || kind;
  if (kind === 'consultation') {
    toast('Consultation paid and booked ✓ Your invoice is under My Invoices.', 'success');
    showTab('my-appts');
    const b = S.appointments.find(function(a) { return a.id === result.booking_id; });
    if (b && typeof showCalendarPrompt === 'function') {
      setTimeout(function() { showCalendarPrompt({ date: b.date, slot: b.slot, appointment_type: b.apptType, client_name: b.name }); }, 1500);
    }
  } else if (kind === 'deposit') {
    toast('Deposit received, thank you! Your order is confirmed ✓', 'success'); showTab('my-invoices');
  } else {
    toast('Paid in full, thank you! Your tax invoice is under My Invoices ✓', 'success'); showTab('my-invoices');
  }
}

async function loadTakenSlots() {
  const r = await _supa.rpc('get_taken_slots');
  if (r.error) { console.warn('get_taken_slots:', r.error.message); return; }
  S.taken = (r.data || []).map(function(t) { return { id: t.id, departmentId: t.department_id, date: t.date, slot: t.slot }; });
}

async function loadBookings() {
  await loadTakenSlots();
  if (S.userType !== 'admin') { loadInvoices(); loadQuotes(); }
  const result = await _supa.from('bookings').select('*').order('date', { ascending: false });
  console.log('[loadBookings] Result:', result);
  if (result.error) { 
    console.error('loadBookings ERROR:', result.error.message, result.error.code, result.error.details);
    toast('Could not load bookings: ' + result.error.message, 'error');
    return;
  }
  console.log('[loadBookings] Raw data:', result.data);
  if (!result.data || !result.data.length) { 
    console.log('[loadBookings] No data found, setting appointments to []');
    S.appointments = []; 
    return;
  }
  S.appointments = result.data.filter(function(b){ return b.status !== 'pending_payment'; }).map(_mapBooking);
  console.log('[loadBookings] Mapped appointments:', S.appointments);
}

/* ═══════════════════════════════════════════════════════════════
   LOAD ALL CLIENT PROFILES FROM SUPABASE (admin use)
   ═══════════════════════════════════════════════════════════════ */
async function loadProfiles() {
  const result = await _supa.from('client_profiles').select('*').order('full_name', { ascending: true });
  if (result.error) { console.error('loadProfiles:', result.error.message); return; }
  S.profiles = result.data || [];
}

/* ═══════════════════════════════════════════════════════════════
   ADMIN LOGIN — signs into Supabase so RLS policy passes
   ═══════════════════════════════════════════════════════════════ */
const ADMIN_EMAIL = APPOINTLY_CONFIG.ADMIN_EMAIL; // must match your RLS policy email

async function doAdminLogin() {
  const pass = document.getElementById('adm-pass').value;
  if (!pass) { toast('Please enter your password', 'error'); return; }

  toast('Signing in...', 'info');

  // Sign in to Supabase so the JWT is set and RLS policy passes
  const { data, error } = await _supa.auth.signInWithPassword({
    email    : ADMIN_EMAIL,
    password : pass,
  });

  if (error) { toast('Login failed: ' + error.message, 'error'); return; }

  // Check the email matches the admin
  if (data.user.email !== ADMIN_EMAIL) {
    await _supa.auth.signOut();
    toast('Unauthorised', 'error');
    return;
  }


  // Now authenticated — RLS policy will allow full access
  await loadBookings();
  await loadProfiles();

  S.user     = { name: 'Madelain', email: ADMIN_EMAIL };
  S.userType = 'admin';

  closeModal('admin-login-modal');
  document.getElementById('client-nav').classList.add('hidden');
  document.getElementById('admin-nav').classList.remove('hidden');
  document.getElementById('top-avatar').textContent = 'M';
  document.getElementById('drawer-client').style.display = 'none';
  document.getElementById('drawer-admin').style.display  = 'block';
  showScreen('app');
  renderAdminHome();
  showTab('admin-home');

  // Start live subscriptions and polling so admin sees updates instantly
  _startRealtimeBookings();
  _startRealtimeProfiles();
  _startAdminPolling();
  _startActivityListeners();
  _resetInactivityTimer();

  toast('Welcome back, Madelain', 'success');
}

/* ═══════════════════════════════════════════════════════════════
   SAVE MANUAL BOOKING (admin portal)
   ═══════════════════════════════════════════════════════════════ */
async function doManualBooking() {
  const name    = document.getElementById('mb-name').value.trim();
  const phone   = document.getElementById('mb-phone').value.trim();
  const docId   = 1;
  const dateVal = document.getElementById('mb-date').value;
  const slot    = document.getElementById('mb-slot').value;

  if (!name || !phone || !docId || !dateVal) {
    toast('Please fill in all required fields', 'error');
    return;
  }

  const doc = DOCTORS.find(function(d) { return d.id === docId; });
  const booking = {
    department_id   : docId,
    department_name : doc.name,
    date            : dateVal,
    slot            : slot,
    name            : name,
    phone           : phone,
    email           : document.getElementById('mb-email').value,
    company         : '',
    reason          : document.getElementById('mb-reason').value,
    source          : 'phone',
    status          : 'confirmed',
    appointment_type: document.getElementById('mb-type').value,
    payment_status  : document.getElementById('mb-type').value === 'consultation' ? 'unpaid' : 'not_required',
  };

  const result = await _supa.from('bookings').insert(booking).select().single();
  if (result.error) { toast('Booking failed: ' + result.error.message, 'error'); return; }

  S.appointments.push(_mapBooking(Object.assign({}, booking, result.data)));
  closeModal('manual-book-modal');
  toast('Booking saved for ' + name + ' with ' + doc.name + ' on ' + fmtDate(dateVal) + ' at ' + slot + ' ✓', 'success');
  renderAdminHome();
  renderAdminBookings();
}

/* ═══════════════════════════════════════════════════════════════
   ADMIN CANCEL APPOINTMENT
   ═══════════════════════════════════════════════════════════════ */
async function adminCancelAppt(id) {
  if (!confirm('Cancel this appointment? This cannot be undone.')) return;

  const result = await _supa.from('bookings')
    .update({ status: 'cancelled' })
    .eq('id', id);

  if (result.error) { toast('Cancel failed: ' + result.error.message, 'error'); return; }

  const appt = S.appointments.find(function(a) { return a.id === id; });
  if (appt) appt.status = 'cancelled';

  toast('Appointment for ' + (appt ? appt.name : '') + ' has been cancelled.', 'warn');
  renderAdminHome();
  renderAdminScheduleForDate();
  renderAdminBookings();
}