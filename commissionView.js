import { calcYcrDealRow } from './supabaseClient.js';

const ROLE_LABELS = {
  admin: 'ผู้ดูแลระบบ',
  hr_admin: 'ผู้ดูแลฝ่ายบุคคล',
  hr_no_comm: 'เจ้าหน้าที่ฝ่ายบุคคล',
  ag_inhouse: 'ที่ปรึกษาอสังหาริมทรัพย์',
};

function formatRoleLabel(role) {
  return ROLE_LABELS[role] ?? 'ไม่ระบุสิทธิ์';
}

function formatMoney(val) {
  const num = Number(val);
  return (Number.isFinite(num) ? num : 0).toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeCsv(val) {
  const s = String(val ?? '').replace(/"/g, '""');
  return `"${s}"`;
}

function getDealMonth(deal) {
  const raw =
    deal?.payout_date ||
    deal?.close_date ||
    deal?.payout_month ||
    deal?.deal_month ||
    deal?.created_at ||
    '';
  return String(raw).slice(0, 7);
}

function getDealPrice(deal) {
  return Number(deal?.deal_value ?? deal?.deal_price ?? deal?.amount ?? 0) || 0;
}

function getDealCode(deal) {
  return deal?.deal_code || deal?.inv_no || deal?.invoice_no || '-';
}

function getUnitLabel(deal) {
  return deal?.unit_code || deal?.project_unit || deal?.title || '-';
}

function getDealType(deal) {
  return deal?.deal_type || deal?.contract_type || '-';
}

function getCaseLabel(deal) {
  return deal?.case_type || deal?.case_label || deal?.payout_status || '-';
}

export function renderCommissionView(
  container,
  { profile, perms, deals = [], selectedMonth = '' }
) {
  if (!container) return;

  const isHrBlocked =
    profile?.ag_role === 'hr_no_comm' || profile?.hivework_role === 'hr_admin';

  if (!perms?.canViewDeals || isHrBlocked) {
    container.innerHTML = `
      <div class="bg-white border border-slate-200 rounded-xl p-6 text-slate-600">
        บัญชีของคุณไม่มีสิทธิ์เข้าถึงข้อมูลดีลและค่าคอมมิชชั่น
      </div>
    `;
    return;
  }

  const safeDeals = Array.isArray(deals) ? deals : [];

  const months = Array.from(
    new Set(safeDeals.map(getDealMonth).filter((m) => /^\d{4}-\d{2}$/.test(m)))
  )
    .sort()
    .reverse();

  const activeMonth = selectedMonth || months[0] || '';
  const filteredDeals = activeMonth
    ? safeDeals.filter((d) => getDealMonth(d).startsWith(activeMonth))
    : safeDeals;

  let totalCompanyComm = 0;
  let totalYcrCredit = 0;

  const rowsHtml = filteredDeals.length
    ? filteredDeals
        .map((deal, idx) => {
          const calc = calcYcrDealRow(deal) || {};
          const dealPrice = getDealPrice(deal);
          const companyCommission =
            Number(calc.companyCommission ?? deal?.commission_amount ?? 0) || 0;
          const splitA = Number(calc.splitA ?? 0) || 0;
          const splitB = Number(calc.splitB ?? 0) || 0;
          const splitC = Number(calc.splitC ?? 0) || 0;
          const ycrPercent = Number(calc.ycrPercent ?? 0) || 0;
          const ycrCredit = Number(calc.ycrCredit ?? 0) || 0;

          totalCompanyComm += companyCommission;
          totalYcrCredit += ycrCredit;

          return `
            <tr class="border-b border-slate-100 hover:bg-slate-50/70">
              <td class="px-3 py-2 text-center text-slate-600">${idx + 1}</td>
              <td class="px-3 py-2 font-mono text-xs text-slate-800">${escapeHtml(getDealCode(deal))}</td>
              <td class="px-3 py-2 text-slate-800">${escapeHtml(getUnitLabel(deal))}</td>
              <td class="px-3 py-2 text-slate-700">${escapeHtml(getDealType(deal))}</td>
              <td class="px-3 py-2 text-right tabular-nums">${formatMoney(dealPrice)}</td>
              <td class="px-3 py-2 text-right tabular-nums font-medium">${formatMoney(companyCommission)}</td>
              <td class="px-3 py-2 text-slate-700">${escapeHtml(getCaseLabel(deal))}</td>
              <td class="px-3 py-2 text-right tabular-nums">${splitA}%</td>
              <td class="px-3 py-2 text-right tabular-nums">${splitB}%</td>
              <td class="px-3 py-2 text-right tabular-nums">${splitC}%</td>
              <td class="px-3 py-2 text-right tabular-nums font-medium text-sky-700">${ycrPercent}%</td>
              <td class="px-3 py-2 text-right tabular-nums font-semibold text-emerald-700">${formatMoney(ycrCredit)}</td>
            </tr>
          `;
        })
        .join('')
    : `
      <tr>
        <td colspan="12" class="px-4 py-8 text-center text-slate-400">
          ยังไม่มีรายการดีลสำหรับเดือนที่เลือก
        </td>
      </tr>
    `;

  const todayStr = new Date().toLocaleDateString('th-TH');
  const roleLabel = formatRoleLabel(profile?.ag_role);

  container.innerHTML = `
    <div class="space-y-4">
      <div class="bg-white border border-slate-200 rounded-xl p-5">
        <div class="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div>
            <h2 class="text-lg font-semibold text-slate-900">
              แบบฟอร์มเบิกค่าคอมมิชชั่น (สำหรับ Agent RST-SP)
            </h2>
            <div class="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 text-sm text-slate-700">
              <div><span class="text-slate-500">ชื่อ - นามสกุล ผู้เบิก:</span> <strong class="font-medium">${escapeHtml(profile?.full_name || '-')}</strong></div>
              <div><span class="text-slate-500">รหัสพนักงาน:</span> <strong class="font-medium">${escapeHtml(profile?.employee_code || '-')}</strong></div>
              <div><span class="text-slate-500">วันที่ยื่นเบิก:</span> <strong class="font-medium">${escapeHtml(todayStr)}</strong></div>
              <div><span class="text-slate-500">บทบาท:</span> <strong class="font-medium">${escapeHtml(roleLabel)}</strong></div>
            </div>
          </div>

          <div class="w-full lg:w-80 border border-slate-200 rounded-lg overflow-hidden text-sm">
            <div class="grid grid-cols-2 bg-slate-100 border-b border-slate-200">
              <div class="px-3 py-2 font-semibold text-slate-800">ประจำเดือน:</div>
              <div class="px-2 py-1.5 bg-white">
                <select id="commissionMonthSelect" class="w-full text-sm border border-slate-300 rounded px-2 py-1">
                  <option value="">ทั้งหมด</option>
                  ${months
                    .map(
                      (m) =>
                        `<option value="${escapeHtml(m)}" ${m === activeMonth ? 'selected' : ''}>${escapeHtml(m)}</option>`
                    )
                    .join('')}
                </select>
              </div>
            </div>
            <div class="grid grid-cols-2 border-b border-slate-200">
              <div class="px-3 py-2 text-slate-600">ยอดเครดิต YCR ของเดือนนี้</div>
              <div class="px-3 py-2 text-right font-semibold tabular-nums bg-sky-50 text-sky-900">
                ${formatMoney(totalYcrCredit)}
              </div>
            </div>
            <div class="grid grid-cols-2">
              <div class="px-3 py-2 font-medium text-slate-800 bg-amber-50">ค่าคอมมิชชั่นจ่ายสุทธิ</div>
              <div class="px-3 py-2 text-right font-bold tabular-nums bg-amber-100 text-amber-950">
                ${formatMoney(totalYcrCredit)}
              </div>
            </div>
          </div>
        </div>

        <div class="mt-4 flex flex-wrap items-center justify-end gap-2">
          <button
            id="exportCommissionCsvBtn"
            type="button"
            class="px-3.5 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            ส่งออก CSV
          </button>
        </div>
      </div>

      <div class="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div class="overflow-x-auto">
          <table class="min-w-full text-xs">
            <thead>
              <tr class="bg-sky-900 text-white">
                <th rowspan="2" class="px-3 py-2 border-r border-sky-800">ลำดับ</th>
                <th rowspan="2" class="px-3 py-2 border-r border-sky-800">INV.NO / รหัสดีล</th>
                <th rowspan="2" class="px-3 py-2 border-r border-sky-800">ชื่อโครงการ/เลขที่ห้อง</th>
                <th rowspan="2" class="px-3 py-2 border-r border-sky-800">ประเภทสัญญา</th>
                <th rowspan="2" class="px-3 py-2 border-r border-sky-800 text-right">ราคาขายหรือค่าเช่า</th>
                <th rowspan="2" class="px-3 py-2 border-r border-sky-800 text-right">ค่าคอมมิชชั่นที่เข้าบริษัท</th>
                <th rowspan="2" class="px-3 py-2 border-r border-sky-800">กรณี</th>
                <th colspan="3" class="px-3 py-1.5 border-b border-r border-sky-800 text-center">ผลงานแบ่งตามเครดิต YCR</th>
                <th rowspan="2" class="px-3 py-2 border-r border-sky-800 text-right">เครดิต YCR ที่ได้รับ</th>
                <th rowspan="2" class="px-3 py-2 text-right">ยอดเครดิต YCR</th>
              </tr>
              <tr class="bg-sky-800 text-sky-50">
                <th class="px-2 py-1.5 border-r border-sky-700 text-right">A หาลูกค้า</th>
                <th class="px-2 py-1.5 border-r border-sky-700 text-right">B ปิดการขาย</th>
                <th class="px-2 py-1.5 border-r border-sky-700 text-right">C หาทรัพย์</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
            <tfoot>
              <tr class="bg-slate-100 font-semibold text-slate-900">
                <td colspan="5" class="px-3 py-2.5 text-right">รวมทั้งหมด</td>
                <td class="px-3 py-2.5 text-right tabular-nums">${formatMoney(totalCompanyComm)}</td>
                <td colspan="5"></td>
                <td class="px-3 py-2.5 text-right tabular-nums text-emerald-800">${formatMoney(totalYcrCredit)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#commissionMonthSelect')?.addEventListener('change', (e) => {
    renderCommissionView(container, {
      profile,
      perms,
      deals: safeDeals,
      selectedMonth: e.target.value,
    });
  });

  container.querySelector('#exportCommissionCsvBtn')?.addEventListener('click', () => {
    const headers = [
      'ลำดับ',
      'INV.NO / รหัสดีล',
      'ชื่อโครงการ/เลขที่ห้อง',
      'ประเภทสัญญา',
      'ราคาขายหรือค่าเช่า',
      'ค่าคอมมิชชั่นที่เข้าบริษัท',
      'กรณี',
      'A หาลูกค้า (%)',
      'B ปิดการขาย (%)',
      'C หาทรัพย์ (%)',
      'เครดิต YCR ที่ได้รับ (%)',
      'ยอดเครดิต YCR',
    ];
    const lines = [headers.map(escapeCsv).join(',')];

    filteredDeals.forEach((deal, idx) => {
      const calc = calcYcrDealRow(deal) || {};
      const dealPrice = getDealPrice(deal);
      const companyCommission =
        Number(calc.companyCommission ?? deal?.commission_amount ?? 0) || 0;
      const splitA = Number(calc.splitA ?? 0) || 0;
      const splitB = Number(calc.splitB ?? 0) || 0;
      const splitC = Number(calc.splitC ?? 0) || 0;
      const ycrPercent = Number(calc.ycrPercent ?? 0) || 0;
      const ycrCredit = Number(calc.ycrCredit ?? 0) || 0;

      lines.push(
        [
          idx + 1,
          getDealCode(deal),
          getUnitLabel(deal),
          getDealType(deal),
          dealPrice,
          companyCommission,
          getCaseLabel(deal),
          splitA,
          splitB,
          splitC,
          ycrPercent,
          ycrCredit,
        ]
          .map(escapeCsv)
          .join(',')
      );
    });

    const blob = new Blob(['\uFEFF' + lines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `commission_${profile?.employee_code || 'user'}_${activeMonth || 'all'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });
}
