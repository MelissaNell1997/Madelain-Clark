/* ═══════════════════════════════════════════════════════════════
   config.js — Madelain Clark booking portal settings
   Supabase project: Madelain Clark Booking Portal (public anon key, safe in the browser).
   ═══════════════════════════════════════════════════════════════ */
const APPOINTLY_CONFIG = {
  SUPABASE_URL      : 'https://ssrgapsyksluhdkxgokh.supabase.co',
  SUPABASE_ANON_KEY : 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNzcmdhcHN5a3NsdWhka3hnb2toIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc2NzU1NzMsImV4cCI6MjExMzI1MTU3M30.n1z1UGED9yvZ1KSdb_BP7UIXFAWdARf2hbvJS_1UrMc',
  ADMIN_EMAIL       : 'madelainclark@gmail.com',   // the studio login
  STUDIO_URL        : '../studio/',                // Office Buddy studio for Madelain
  CONSULTATION_FEE  : 350,                         // rand
  PAYMENT_LINK      : '',
  ONLINE_PAYMENTS   : false,   // true once iKhokha is connected (consultations + deposits + balances)
  GOOGLE_LOGIN: true,
  GOOGLE_CLIENT_ID: '302709847589-33nni6c7gpkrkggn4nhope560279r1rl.apps.googleusercontent.com',  // public Web client ID (Google sign-in shows the site, not supabase.co)
  STUDIO_WHATSAPP   : '27825051093',
};
