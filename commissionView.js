import { calcYcrDealRow } from './supabaseClient.js';

const VAT_RATE = 0.07;

const DEAL_TYPE_META = {
  SALE: { label: 'งานขาย SDT', capB: 50, teamPool: 100, companyPool: 0 },
  RST_SHOP: { label: 'งานเช่า RST (ใน Shop)', capB: 40, teamPool: 90, companyPool: 10 },
  RST_OUT: { label: 'งานเช่า RST (นอก Shop)', capB: 50, teamPool: 100, companyPool: 0 },
};

const ROLE_LABELS = {
  admin: 'ผู้ดูแลระบบ',
  hr_admin: 'ผู้ดูแลฝ่ายบุคคล',
  hr_no_comm: 'เจ้าหน้าที่ฝ่ายบุคคล',
  ag_inhouse: 'ที่ปรึกษาอสังหาริมทรัพย์',
};

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const fmtMoney = (v) =>
  num(v).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function calcExVat(amount, includesVat = true) {
  const gross = num(amount);
  if (!includesVat) return gross;
  return gross / (1 + VAT_RATE);
}

function getHiddenCostTotal(deal) {
  return (
    num(deal?.hidden_cost_cleaning) +
    num(deal?.hidden_cost_aircon) +
    num(deal?.hidden_cost_other)
  );
}

function resolveProjectName(deal, projectsMap) {
  if (deal?.project_id && projectsMap.has(deal.project_id)) {
    const p = projectsMap.get(deal.project_id);
    return p.project_name_th || p.project_name_en || '-';
  }
  return deal?.project_name_th || deal?.project_name || '-';
}

export function renderCommissionView(
  container,
  {
    profile,
    perms,
    deals = [],
    projects = [],
    usersMap = {},
    selectedMonth = '',
    selectedType = '',
    searchQuery = '',
    specialFormOpen = false,
    specialError = '',
    onSubmitSpecialCase,
  }
) {
  if (!container) return;

  const isHrBlocked =
    profile?.ag_role === 'hr_no_comm' || profile?.hivework_role === 'hr_admin';
  if (!perms?.canViewDeals || isHrBlocked) {
    container.innerHTML = `
      <div class="bg-white border border-slate-200 rounded-xl p-6 text-slate-600">
        บัญชีของคุณไม่มีสิทธิ์เข้าถึงรายงานเบิกคอมมิชชั่น
      </div>
    `;
    return;
  }

  const isAdmin = profile?.ag_role === 'admin';
  const projectsMap = new Map((Array.isArray(projects) ? projects : []).map((p) => [p.id, p]));

  const months = [
    ...new Set(
      deals
        .map((d) => String(d.payout_date || d.close_date || '').slice(0, 7))
        .filter((m) => /^\d{4}-\d{2}$/.test(m))
    ),
  ]
    .sort()
    .reverse();

  const activeMonth = selectedMonth || months[0] || '';
  const q = String(searchQuery || '').trim().toLowerCase();

  const rows = deals.filter((d) => {
    const mOk = !activeMonth || String(d.payout_date || d.close_date || '').startsWith(activeMonth);
    const tOk = !selectedType || d.deal_type === selectedType;
    const projName = resolveProjectName(d, projectsMap).toLowerCase();
    const inv = String(d.invoice_no || d.deal_code || '').toLowerCase();
    const unit = String(d.unit_code || '').toLowerCase();
    const qOk = !q || inv.includes(q) || projName.includes(q) || unit.includes(q);
    return mOk && tOk && qOk;
  });

  let sumSalesExVat = 0;
  let sumPersonalComm = 0;
  let sumPendingSpecial = 0;
  let sumHiddenCost = 0;

  const bodyHtml = rows.length
    ? rows
        .map((d, idx) => {
          const calc = calcYcrDealRow(d) || {};
          const meta = DEAL_TYPE_META[d.deal_type] || { label: d.deal_type || '-' };
          const includesVat = d.commission_includes_vat !== false;

          const salesExVat = calcExVat(d.deal_value ?? d.deal_price ?? 0, includesVat);
          const companyCommExVat = calcExVat(
            calc.companyCommission ?? d.commission_amount ?? 0,
            includesVat
          );
          const ycrPct = num(calc.ycrPercent);
          const personalComm = (companyCommExVat * ycrPct) / 100;

          const hiddenCost = getHiddenCostTotal(d);
          const isSpecial = Boolean(d.is_special_case);
          const isApproved = !isSpecial || d.approval_status === 'approved';

          sumSalesExVat += salesExVat;
          sumHiddenCost += hiddenCost;
          if (isApproved) sumPersonalComm += personalComm;
          else sumPendingSpecial += personalComm;

          const pcName = usersMap[d.pc_user_id] || d.pc_code || '-';
          const foName = usersMap[d.fo_user_id] || d.fo_code || '-';
          const invNo = d.invoice_no || d.deal_code || '-';
          const projectLabel = resolveProjectName(d, projectsMap);

          const statusHtml = isSpecial
            ? d.approval_status === 'approved'
              ? '<span class="px-2 py-0.5 rounded-full text-[11px] bg-emerald-50 text-emerald-700 font-medium">อนุมัติพิเศษ</span>'
              : '<span class="px-2 py-0.5 rounded-full text-[11px] bg-amber-50 text-amber-800 font-medium">รออนุมัติ</span>'
            : '<span class="px-2 py-0.5 rounded-full text-[11px] bg-slate-100 text-slate-700">ตามเกณฑ์</span>';

          return `
            <tr class="border-b border-slate-100 hover:bg-slate-50/80">
              <td class="px-3 py-2.5 text-center text-slate-500">${idx + 1}</td>
              <td class="px-3 py-2.5 font-mono text-xs text-slate-900">${esc(invNo)}</td>
              <td class="px-3 py-2.5 text-slate-800">${esc(projectLabel)}</td>
              <td class="px-3 py-2.5 text-slate-700">${esc(d.unit_code || '-')}</td>
              <td class="px-3 py-2.5"><span class="px-2 py-0.5 rounded bg-sky-50 text-sky-800 text-xs">${esc(meta.label)}</span></td>
              <td class="px-3 py-2.5 text-right tabular-nums">${fmtMoney(salesExVat)}</td>
              <td class="px-3 py-2.5 text-right tabular-nums font-semibold text-emerald-700">${fmtMoney(personalComm)}</td>
              ${
                isAdmin
                  ? `
                    <td class="px-3 py-2.5 text-xs text-slate-700 whitespace-nowrap">
                      PC: ${esc(pcName)} · FO: ${esc(foName)}
                    </td>
                    <td class="px-3 py-2.5 text-right tabular-nums text-rose-700" title="${esc(d.hidden_cost_note || 'แม่บ้าน/แอร์/อื่นๆ')}">
                      ${fmtMoney(hiddenCost)}
                    </td>
                  `
                  : ''
              }
              <td class="px-3 py-2.5">
                ${statusHtml}
                ${
                  isSpecial && d.special_reason
                    ? `<div class="text-[11px] text-slate-500 truncate max-w-[180px]" title="${esc(d.special_reason)}">${esc(d.special_reason)}</div>`
                    : ''
                }
              </td>
            </tr>
          `;
        })
        .join('')
    : `
      <tr>
        <td colspan="${isAdmin ? 10 : 8}" class="px-4 py-10 text-center text-slate-400">
          ไม่พบรายการเบิกคอมมิชชั่น
        </td>
      </tr>
    `;

  const projectOptions = (Array.isArray(projects) ? projects : [])
    .filter((p) => p.is_active !== false)
    .map(
      (p) =>
        `<option value="${esc(p.id)}">${esc(p.project_name_th)} (${esc(p.project_name_en)})</option>`
    )
    .join('');

  container.innerHTML = `
    <div class="space-y-4">
      <div class="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <h2 class="text-lg font-semibold text-slate-900">รายงานเบิกคอมมิชชั่น</h2>
          <p class="text-sm text-slate-500 mt-0.5">
            ${esc(profile?.full_name || '-')} · ${esc(profile?.employee_code || '-')} · ${esc(ROLE_LABELS[profile?.ag_role] || 'ไม่ระบุสิทธิ์')} · หัก VAT 7% ก่อนคำนวณคอมมิชชั่น
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <input
            id="ycrSearch"
            type="search"
            value="${esc(searchQuery)}"
            placeholder="ค้นหา INV / โครงการ / เลขห้อง"
            class="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white w-56"
          />
          <select id="ycrMonth" class="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white">
            <option value="">ทุกเดือน</option>
            ${months.map((m) => `<option value="${esc(m)}" ${m === activeMonth ? 'selected' : ''}>${esc(m)}</option>`).join('')}
          </select>
          <select id="ycrType" class="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white">
            <option value="">ทุกหมวดงาน</option>
            <option value="SALE" ${selectedType === 'SALE' ? 'selected' : ''}>งานขาย SDT</option>
            <option value="RST_SHOP" ${selectedType === 'RST_SHOP' ? 'selected' : ''}>งานเช่า RST (ใน Shop)</option>
            <option value="RST_OUT" ${selectedType === 'RST_OUT' ? 'selected' : ''}>งานเช่า RST (นอก Shop)</option>
          </select>
          <button id="openSpecialBtn" type="button" class="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800">
            + ยื่นเงื่อนไขพิเศษ
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 ${isAdmin ? 'xl:grid-cols-4' : 'xl:grid-cols-3'} gap-3">
        <div class="bg-white border border-slate-200 rounded-xl p-4">
          <div class="text-xs text-slate-500">ยอดขาย / เข้าบริษัท (หัก VAT 7%)</div>
          <div class="text-2xl font-bold text-slate-900 tabular-nums mt-1">${fmtMoney(sumSalesExVat)}</div>
        </div>
        <div class="bg-white border border-slate-200 rounded-xl p-4">
          <div class="text-xs text-slate-500">ค่าคอมมิชชั่นส่วนตัว (อนุมัติแล้ว)</div>
          <div class="text-2xl font-bold text-emerald-700 tabular-nums mt-1">${fmtMoney(sumPersonalComm)}</div>
        </div>
        <div class="bg-white border border-slate-200 rounded-xl p-4">
          <div class="text-xs text-slate-500">รออนุมัติเงื่อนไขพิเศษ</div>
          <div class="text-2xl font-bold text-amber-700 tabular-nums mt-1">${fmtMoney(sumPendingSpecial)}</div>
        </div>
        ${
          isAdmin
            ? `
              <div class="bg-white border border-slate-200 rounded-xl p-4">
                <div class="text-xs text-slate-500">ต้นทุนแฝงรวม (แม่บ้าน/แอร์/อื่นๆ)</div>
                <div class="text-2xl font-bold text-rose-700 tabular-nums mt-1">${fmtMoney(sumHiddenCost)}</div>
              </div>
            `
            : ''
        }
      </div>

      <div id="specialCasePanel" class="${specialFormOpen ? '' : 'hidden '}bg-amber-50/80 border border-amber-200 rounded-2xl p-5">
        <form id="specialCaseForm" class="grid grid-cols-1 md:grid-cols-6 gap-3">
          <input
            name="invoice_no"
            required
            pattern="INV[0-9A-Za-z-]+"
            placeholder="เลขที่ INV เช่น INV2027060001"
            class="md:col-span-2 border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white font-mono"
          />
          <select name="project_id" required class="md:col-span-2 border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white">
            <option value="">เลือกโครงการ (BHub Connect)</option>
            ${projectOptions}
          </select>
          <input
            name="unit_code"
            required
            placeholder="เลขห้อง เช่น A1205"
            class="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
          />
          <select name="deal_type" class="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white">
            <option value="SALE">งานขาย SDT</option>
            <option value="RST_SHOP">เช่า RST (ใน Shop)</option>
            <option value="RST_OUT">เช่า RST (นอก Shop)</option>
          </select>
          <input
            name="override_ycr_percent"
            type="number"
            step="0.5"
            min="0"
            max="100"
            required
            placeholder="% YCR ที่ขอ"
            class="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
          />
          <input
            name="special_reason"
            required
            placeholder="เหตุผลเงื่อนไขพิเศษ (บังคับพิมพ์)"
            class="md:col-span-5 border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
          />
          <p class="${specialError ? '' : 'hidden '}md:col-span-6 text-xs text-rose-700 font-medium">${esc(specialError)}</p>
          <div class="md:col-span-6 flex justify-end gap-2">
            <button id="cancelSpecialBtn" type="button" class="px-3.5 py-1.5 text-sm rounded-lg border border-slate-300 bg-white">ยกเลิก</button>
            <button type="submit" class="px-4 py-1.5 text-sm rounded-lg bg-amber-700 text-white font-medium">ส่งคำขออนุมัติ</button>
          </div>
        </form>
      </div>

      <div class="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div class="overflow-x-auto">
          <table class="min-w-full text-sm">
            <thead class="bg-slate-900 text-white text-xs">
              <tr>
                <th class="px-3 py-3 text-center">#</th>
                <th class="px-3 py-3 text-left">เลขที่ INV</th>
                <th class="px-3 py-3 text-left">โครงการ</th>
                <th class="px-3 py-3 text-left">เลขห้อง</th>
                <th class="px-3 py-3 text-left">หมวดงาน</th>
                <th class="px-3 py-3 text-right">ยอดขาย (หัก VAT 7%)</th>
                <th class="px-3 py-3 text-right">คอมมิชชั่นส่วนตัว</th>
                ${
                  isAdmin
                    ? `
                      <th class="px-3 py-3 text-left">Cross Check (PC/FO)</th>
                      <th class="px-3 py-3 text-right">ต้นทุนแฝง</th>
                    `
                    : ''
                }
                <th class="px-3 py-3 text-left">สถานะ</th>
              </tr>
            </thead>
            <tbody>${bodyHtml}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const rerender = (patch = {}) =>
    renderCommissionView(container, {
      profile,
      perms,
      deals,
      projects,
      usersMap,
      selectedMonth: activeMonth,
      selectedType,
      searchQuery,
      specialFormOpen,
      onSubmitSpecialCase,
      ...patch,
    });

  container.querySelector('#ycrSearch')?.addEventListener('input', (e) => rerender({ searchQuery: e.target.value }));
  container.querySelector('#ycrMonth')?.addEventListener('change', (e) => rerender({ selectedMonth: e.target.value }));
  container.querySelector('#ycrType')?.addEventListener('change', (e) => rerender({ selectedType: e.target.value }));
  container.querySelector('#openSpecialBtn')?.addEventListener('click', () => rerender({ specialFormOpen: !specialFormOpen }));
  container.querySelector('#cancelSpecialBtn')?.addEventListener('click', () => rerender({ specialFormOpen: false, specialError: '' }));

  container.querySelector('#specialCaseForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.currentTarget).entries());
    payload.override_ycr_percent = num(payload.override_ycr_percent);
    payload.is_special_case = true;
    payload.approval_status = 'pending_admin';
    if (!String(payload.special_reason || '').trim()) {
      rerender({ specialFormOpen: true, specialError: 'กรุณาระบุเหตุผลเงื่อนไขพิเศษ' });
      return;
    }
    if (typeof onSubmitSpecialCase === 'function') {
      await onSubmitSpecialCase(payload);
    }
  });
}
