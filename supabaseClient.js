import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const SUPABASE_URL =
  (typeof window !== 'undefined' && window.__ENV__?.SUPABASE_URL) ||
  'https://dfzxjkomygenmexjkoqq.supabase.co';

export const SUPABASE_PUBLISHABLE_KEY =
  (typeof window !== 'undefined' && window.__ENV__?.SUPABASE_PUBLISHABLE_KEY) ||
  'sb_publishable_NFanXlfreB5ndvlmui8Q8Q_8DKvw_hB';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});

const FALLBACK_PROFILE_KEY = 'hivebiz_crm_fallback_profile';

export async function signInAgUser(empCodeOrEmail, password) {
  const raw = String(empCodeOrEmail || '').trim();
  if (!raw) throw new Error('กรุณากรอกรหัสพนักงาน');

  let email = raw.toLowerCase();

  if (!raw.includes('@')) {
    const code = raw.toUpperCase();
    const { data: matchedUser, error: lookupError } = await supabase
      .from('ag_inhouse_users')
      .select('email, employee_code, employment_status')
      .ilike('employee_code', code)
      .maybeSingle();

    if (lookupError) {
      throw new Error(`ค้นหารหัสพนักงานไม่สำเร็จ: ${lookupError.message}`);
    }
    if (!matchedUser?.email) {
      throw new Error('ไม่พบรหัสพนักงานนี้ในระบบหรือยังไม่ได้ผูกอีเมล');
    }
    if (matchedUser.employment_status === 'resigned') {
      throw new Error('พนักงานพ้นสภาพการปฏิบัติงานแล้ว');
    }
    email = String(matchedUser.email).trim().toLowerCase();
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;

  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(FALLBACK_PROFILE_KEY);
  }
  return data.user;
}

export async function signOutAgUser() {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(FALLBACK_PROFILE_KEY);
    window.sessionStorage.clear();
    Object.keys(window.localStorage).forEach((key) => {
      if (key.startsWith('sb-') && key.endsWith('-auth-token')) {
        window.localStorage.removeItem(key);
      }
    });
  }

  try {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) throw error;
  } catch (err) {
    console.warn('signOut fallback:', err?.message || err);
  }
}

export async function getCurrentAgProfile() {
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError || !session?.user) return null;

  const { data, error } = await supabase
    .from('ag_inhouse_users')
    .select(
      'employee_id, user_id, employee_code, full_name, nickname, email, supervisor_id, hivework_role, hivework_level, employment_status, ag_role'
    )
    .eq('user_id', session.user.id)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export function getMenuPermissions(profile) {
  const role = profile?.ag_role;
  const isHrBlocked =
    role === 'hr_no_comm' || profile?.hivework_role === 'hr_admin';

  return {
    canViewDashboard: Boolean(profile),
    canViewProperties: Boolean(profile),
    canViewLeads: Boolean(profile),
    canViewDeals: Boolean(profile) && !isHrBlocked,
    canViewCommissionSettings: role === 'admin' && !isHrBlocked,
    canViewAllTeamData: role === 'admin' && !isHrBlocked,
    canManualOverrideCommission: role === 'admin' && !isHrBlocked,
  };
}

export function calcYcrDealRow(deal) {
  const companyCommission = Number(deal?.company_commission ?? deal?.commission_amount ?? 0);
  const splitA = Number(deal?.split_a ?? 0);
  const splitB = Number(deal?.split_b ?? 0);
  const splitC = Number(deal?.split_c ?? 0);
  const ycrPercent = splitA + splitB + splitC;
  const ycrCredit = (companyCommission * ycrPercent) / 100;
  return { companyCommission, splitA, splitB, splitC, ycrPercent, ycrCredit };
}
