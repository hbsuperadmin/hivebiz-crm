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

// ล็อกอินด้วยอีเมลและรหัสผ่านของ HiveWork
export async function signInAgUser(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.user;
}

// ออกจากระบบ
export async function signOutAgUser() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

// ดึงข้อมูลสิทธิ์ของผู้ใช้ปัจจุบันจาก View ag_inhouse_users
export async function getCurrentAgProfile() {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) throw authError;
  if (!user) return null;

  const { data, error } = await supabase
    .from('ag_inhouse_users')
    .select(
      'employee_id, user_id, employee_code, full_name, nickname, email, supervisor_id, hivework_role, hivework_level, employment_status, ag_role'
    )
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) throw error;
  return data; // ถ้ายังไม่ผูก auth_user_id ใน hr_employees จะคืนค่า null แทนการพัง
}

// กติกาการแสดงเมนูฝั่งหน้าบ้าน (ทำงานควบคู่กับ RLS ใน Supabase เสมอ)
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