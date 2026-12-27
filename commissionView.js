import { calcYcrDealRow } from './supabaseClient.js';

const DEAL_TYPE_META = {
  SALE: {
    label: 'งานขาย SDT',
    shortLabel: 'SDT · ขาย',
    capB: 50,
    teamPool: 100,
    companyPool: 0,
    allowedB: ['YCR_B1_OWN', 'YCR_B1_BUY'],
  },
  RST_SHOP: {
    label: 'งานเช่า RST (ใน Shop)',
    shortLabel: 'RST · ใน Shop',
    capB: 40,
    teamPool: 90,
    companyPool: 10,
    allowedB: ['YCR_B2_OWN', 'YCR_B2_TEN'],
  },
  RST_OUT: {
    label: 'งานเช่า RST (นอก Shop)',
    shortLabel: 'RST · นอก Shop',
    capB: 50,
    teamPool: 100,
    companyPool: 0,
    allowedB: ['YCR_B3_OWN', 'YCR_B3_TEN'],
  },
};

const C_MODE_META = {
  C_PC_ALL: { label: 'PC ดูแลเองทั้งหมด (5% + 5%)', pcShare: 10, transferShare: 0 },
  C_SPLIT: { label: 'แบ่งบางส่วน (PC 5% + ผู้รับช่วง 5%)', pcShare: 5, transferShare: 5 },
  C_TRANSFER: { label: 'ส่งต่อทั้งหมด (ผู้รับช่วง 10%)', pcShare: 0, transferShare: 10 },
};

const ROLE_LABELS = {
  admin: 'ผู้ดูแลระบบ',
  hr_admin: 'ผู้ดูแลฝ่ายบุคคล',
  hr_no_comm: 'เจ้าหน้าที่ฝ่ายบุคคล',
  ag_inhouse: 'ที่ปรึกษาอสังหาริมทรัพย์',
};

const fmtMoney = (n) =>
  (Number.isFinite(Number(n)) ? Number(n) : 0).toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const escapeCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

function getDealMonth(deal) {
  return String(
    deal?.payout_date || deal?.close_date || deal?.payout_month || deal?.deal_month || ''
  ).slice(0, 7);
}

function getDealValue(deal) {
  return Number(deal?.deal_value ?? deal?.deal_price ?? deal?.amount ?? 0) || 0;
}

function validateSpecialCase(payload) {
  const meta = DEAL_TYPE_META[payload.deal_type] || DEAL_TYPE_META.SALE;
  const splitA = Number(payload.split_a || 0);
  const splitB = Number(payload.split_b || 0);
  const overridePct = Number(payload.override_ycr_percent || 0);
  const reason = String(payload.special_reason || '').trim();

  if (!reason) {
    return 'กรุณาระบุเหตุผลเงื่อนไขพิเศษก่อนส่งคำขอ';
  }
  if (!Number.isFinite(overridePct) || overridePct < 0 || overridePct > 100) {
    return 'เปอร์เซ็นต์ YCR ที่ขอต้องอยู่ระหว่าง 0–100%';
  }
  if (splitB > meta.capB) {
    return `สัดส่วนฝั่ง B (${splitB}%) เกินเพดานของ ${meta.label} (${meta.capB}%)`;
  }
  if (splitA + splitB > meta.teamPool) {
    return `ผลรวม A + B เกินเพดานจ่ายทีมของ ${meta.label} (${meta.teamPool}%)`;
  }
  return '';
}

export function renderCommissionView(
  container,
  {
    profile,
    perms,
    deals = [],
    selectedMonth = '',
    selectedType = '',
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
        บัญชีของคุณไม่มีสิทธิ์เข้าถึงข้อมูลดีลและค่าคอมมิชชั่น
      </div>
    `;
    return;
  }

  const safeDeals = Array.isArray(deals) ? deals : [];
  const months = [...new Set(safeDeals.map(getDealMonth).filter((m) => /^\d{4}-\d{2}$/.test(m)))]
    .sort()
    .reverse();

  const activeMonth = selectedMonth || months[0] || '';
  const rows = safeDeals.filter((d) => {
    const mOk = !activeMonth || getDealMonth(d).startsWith(activeMonth);
    const tOk = !selectedType || d.deal_type === selectedType;
    return mOk && tOk;
  });

  let sumCompany = 0;
  let sumApprovedCredit = 0;
  let sumPendingSpecial = 0;
  let sumCompanyPool = 0;

  const tableRows = rows.length
    ? rows
        .map((d, i) => {
          const calc = calcYcrDealRow(d) || {};
          const meta = DEAL_TYPE_META[d.deal_type] || {
            label: d.deal_type || '-',
            shortLabel: d.deal_type || '-',
            companyPool: 0,
          };
          const dealValue = getDealValue(d);
          const companyComm = Number(calc.companyCommission ?? d.commission_amount ?? 0) || 0;
          const credit = Number(calc.ycrCredit ?? 0) || 0;
          const poolAmt = (companyComm * meta.companyPool) / 100;
          const isSpecial = Boolean(d.is_special_case);
          const isApproved = !isSpecial || d.approval_status === 'approved';

          sumCompany += companyComm;
          sumCompanyPool += poolAmt;
          if (isApproved) sumApprovedCredit += credit;
          else sumPendingSpecial += credit;

          const statusBadge = isSpecial
            ? d.approval_status === 'approved'
              ? '<span class="px-2 py-0.5 rounded-full text-[11px] bg-emerald-50 text-emerald-700 font-medium">อนุมัติพิเศษ</span>'
              : '<span class="px-2 py-0.5 rounded-full text-[11px] bg-amber-50 text-amber-800 font-medium">รออนุมัติพิเศษ</span>'
            : '<span class="px-2 py-0.5 rounded-full text-[11px] bg-slate-100 text-slate-700">ตามเกณฑ์ YCR</span>';

          const splitText = `A ${Number(calc.splitA || 0)}% · B ${Number(calc.splitB || 0)}% · C ${Number(calc.splitC || 0)}%`;

          return `
            <tr class="border-b border-slate-100 hover:bg-slate-50/80">
              <td class="px-3 py-2.5 text-center text-slate-500">${i + 1}</td>
              <td class="px-3 py-2.5 font-mono text-xs text-slate-800">${esc(d.deal_code || d.inv_no || '-')}</td>
              <td class="px-3 py-2.5 text-slate-800">${esc(d.unit_code || d.project_unit || '-')}</td>
              <td class="px-3 py-2.5">
                <span class="px-2 py-0.5 rounded bg-sky-50 text-sky-800 text-xs font-medium">${esc(meta.shortLabel)}</span>
              </td>
              <td class="px-3 py-2.5 text-right tabular-nums">${fmtMoney(dealValue)}</td>
              <td class="px-3 py-2.5 text-right tabular-nums font-medium">${fmtMoney(companyComm)}</td>
              <td class="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap">${esc(splitText)}</td>
              <td class="px-3 py-2.5 text-right tabular-nums text-sky-700 font-medium">${Number(calc.ycrPercent || 0)}%</td>
              <td class="px-3 py-2.5 text-right tabular-nums font-semibold text-emerald-700">${fmtMoney(credit)}</td>
              <td class="px-3 py-2.5">
                ${statusBadge}
                ${
                  isSpecial && d.special_reason
                    ? `<div class="text-[11px] text-slate-500 truncate max-w-[220px] mt-0.5" title="${esc(d.special_reason)}">${esc(d.special_reason)}</div>`
                    : ''
                }
              </td>
            </tr>
          `;
        })
        .join('')
    : `
      <tr>
        <td colspan="10" class="px-4 py-10 text-center text-slate-400">
          ไม่พบรายการดีลตามตัวกรองที่เลือก
        </td>
      </tr>
    `;

  const roleLabel = ROLE_LABELS[profile?.ag_role] || 'ไม่ระบุสิทธิ์';
  const todayStr = new Date().toLocaleDateString('th-TH');

  container.innerHTML = `
    <div class="space-y-4">
      <div class="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 class="text-lg font-semibold text-slate-900">สรุปและเบิกค่าคอมมิชชั่น (YCR)</h2>
          <p class="text-sm text-slate-500 mt-0.5">
            ${esc(profile?.full_name || '-')} · ${esc(profile?.employee_code || '-')} · ${esc(roleLabel)} · วันที่ ${esc(todayStr)}
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <select id="ycrMonth" class="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white">
            <option value="">ทุกเดือน</option>
            ${months.map((m) => `<option value="${esc(m)}" ${m === activeMonth ? 'selected' : ''}>${esc(m)}</option>`).join('')}
          </select>

          <select id="ycrType" class="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white">
            <option value="">ทุกหมวดงาน</option>
            <option value="SALE" ${selectedType === 'SALE' ? 'selected' : ''}>งานขาย SDT (SALE)</option>
            <option value="RST_SHOP" ${selectedType === 'RST_SHOP' ? 'selected' : ''}>งานเช่า RST · ใน Shop</option>
            <option value="RST_OUT" ${selectedType === 'RST_OUT' ? 'selected' : ''}>งานเช่า RST · นอก Shop</option>
          </select>

          <button
            id="exportCsvBtn"
            type="button"
            class="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50"
          >
            ส่งออก CSV
          </button>

          <button
            id="openSpecialBtn"
            type="button"
            class="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
          >
            + ยื่นเงื่อนไขพิเศษ
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div class="bg-white border border-slate-200 rounded-xl p-4">
          <div class="text-xs text-slate-500">ค่าคอมมิชชั่นจ่ายสุทธิ (อนุมัติแล้ว)</div>
          <div class="text-2xl font-bold text-emerald-700 tabular-nums mt-1">${fmtMoney(sumApprovedCredit)}</div>
        </div>
        <div class="bg-white border border-slate-200 rounded-xl p-4">
          <div class="text-xs text-slate-500">รออนุมัติเงื่อนไขพิเศษ</div>
          <div class="text-2xl font-bold text-amber-700 tabular-nums mt-1">${fmtMoney(sumPendingSpecial)}</div>
        </div>
        <div class="bg-white border border-slate-200 rounded-xl p-4">
          <div class="text-xs text-slate-500">ค่าคอมมิชชั่นเข้าบริษัท</div>
          <div class="text-2xl font-bold text-slate-900 tabular-nums mt-1">${fmtMoney(sumCompany)}</div>
        </div>
        <div class="bg-white border border-slate-200 rounded-xl p-4">
          <div class="text-xs text-slate-500">ส่วนต่าง Shop Pool (10% เช่าใน Shop)</div>
          <div class="text-2xl font-bold text-sky-800 tabular-nums mt-1">${fmtMoney(sumCompanyPool)}</div>
        </div>
      </div>

      <div id="specialCasePanel" class="${specialFormOpen ? '' : 'hidden '}bg-amber-50/80 border border-amber-200 rounded-2xl p-5 space-y-3">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
          <div>
            <h3 class="text-sm font-semibold text-amber-950">ยื่นเบิกเงื่อนไขพิเศษ (ต้องให้ผู้ดูแลระบบอนุมัติก่อนนับยอดจ่ายสุทธิ)</h3>
            <p id="specialRuleHint" class="text-xs text-amber-800 mt-0.5">
              งานขาย SDT: เพดาน B 50% / จ่ายทีม 100% · งานเช่า RST ใน Shop: เพดาน B 40% / จ่ายทีม 90% (+ Pool 10%)
            </p>
          </div>
        </div>

        <form id="specialCaseForm" class="grid grid-cols-1 md:grid-cols-6 gap-3">
          <input
            name="deal_code"
            required
            placeholder="รหัสดีล เช่น DEAL-001"
            class="md:col-span-1 border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
          />
          <select id="specialDealType" name="deal_type" class="md:col-span-1 border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white">
            <option value="SALE">งานขาย SDT</option>
            <option value="RST_SHOP">เช่า RST (ใน Shop)</option>
            <option value="RST_OUT">เช่า RST (นอก Shop)</option>
          </select>
          <select id="specialCMode" name="c_mode" class="md:col-span-1 border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white">
            <option value="C_PC_ALL">C: PC ทั้งหมด (10%)</option>
            <option value="C_SPLIT">C: แบ่งขา (5%+5%)</option>
            <option value="C_TRANSFER">C: ส่งต่อ (10%)</option>
          </select>
          <input
            name="split_a"
            type="number"
            step="1"
            min="0"
            max="100"
            value="40"
            placeholder="A (%)"
            class="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
          />
          <input
            name="split_b"
            type="number"
            step="1"
            min="0"
            max="50"
            value="40"
            placeholder="B (%)"
            class="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
          />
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
            placeholder="พิมพ์เหตุผลเงื่อนไขพิเศษ (บังคับกรอก)"
            class="md:col-span-6 border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
          />
          <p id="specialFormError" class="${specialError ? '' : 'hidden '}md:col-span-6 text-xs text-rose-700 font-medium">
            ${esc(specialError)}
          </p>
          <div class="md:col-span-6 flex justify-end gap-2">
            <button id="cancelSpecialBtn" type="button" class="px-3.5 py-1.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-700">
              ยกเลิก
            </button>
            <button type="submit" class="px-4 py-1.5 text-sm rounded-lg bg-amber-700 text-white font-medium hover:bg-amber-800">
              ส่งคำขออนุมัติ
            </button>
          </div>
        </form>
      </div>

      <div class="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div class="overflow-x-auto">
          <table class="min-w-full text-sm">
            <thead class="bg-slate-900 text-white text-xs">
              <tr>
                <th class="px-3 py-3 text-center">#</th>
                <th class="px-3 py-3 text-left">รหัสดีล</th>
                <th class="px-3 py-3 text-left">โครงการ/ห้อง</th>
                <th class="px-3 py-3 text-left">หมวดงาน</th>
                <th class="px-3 py-3 text-right">มูลค่าดีล</th>
                <th class="px-3 py-3 text-right">คอมบริษัท</th>
                <th class="px-3 py-3 text-left">สัดส่วน YCR</th>
                <th class="px-3 py-3 text-right">% YCR</th>
                <th class="px-3 py-3 text-right">เครดิตผู้เบิก</th>
                <th class="px-3 py-3 text-left">สถานะ / หมายเหตุ</th>
              </tr>
            </thead>
            <tbody>${tableRows}</tbody>
            <tfoot>
              <tr class="bg-slate-50 font-semibold text-slate-900 text-xs">
                <td colspan="5" class="px-3 py-3 text-right">รวมตามตัวกรอง</td>
                <td class="px-3 py-3 text-right tabular-nums">${fmtMoney(sumCompany)}</td>
                <td colspan="2"></td>
                <td class="px-3 py-3 text-right tabular-nums text-emerald-800">${fmtMoney(sumApprovedCredit)}</td>
                <td class="px-3 py-3 text-amber-800 tabular-nums">รอ: ${fmtMoney(sumPendingSpecial)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  `;

  const updateHint = () => {
    const dealType = container.querySelector('#specialDealType')?.value || 'SALE';
    const meta = DEAL_TYPE_META[dealType] || DEAL_TYPE_META.SALE;
    const hint = container.querySelector('#specialRuleHint');
    if (hint) {
      hint.textContent = `${meta.label}: เพดาน B ${meta.capB}% · จ่ายทีม ${meta.teamPool}%${
        meta.companyPool ? ` · หัก Pool บริษัท ${meta.companyPool}% อัตโนมัติ` : ''
      }`;
    }
  };
  updateHint();

  container.querySelector('#specialDealType')?.addEventListener('change', updateHint);

  container.querySelector('#ycrMonth')?.addEventListener('change', (e) =>
    renderCommissionView(container, {
      profile,
      perms,
      deals: safeDeals,
      selectedMonth: e.target.value,
      selectedType,
      specialFormOpen,
      onSubmitSpecialCase,
    })
  );

  container.querySelector('#ycrType')?.addEventListener('change', (e) =>
    renderCommissionView(container, {
      profile,
      perms,
      deals: safeDeals,
      selectedMonth: activeMonth,
      selectedType: e.target.value,
      specialFormOpen,
      onSubmitSpecialCase,
    })
  );

  container.querySelector('#openSpecialBtn')?.addEventListener('click', () =>
    renderCommissionView(container, {
      profile,
      perms,
      deals: safeDeals,
      selectedMonth: activeMonth,
      selectedType,
      specialFormOpen: !specialFormOpen,
      onSubmitSpecialCase,
    })
  );

  container.querySelector('#cancelSpecialBtn')?.addEventListener('click', () =>
    renderCommissionView(container, {
      profile,
      perms,
      deals: safeDeals,
      selectedMonth: activeMonth,
      selectedType,
      specialFormOpen: false,
      onSubmitSpecialCase,
    })
  );

  container.querySelector('#specialCaseForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = Object.fromEntries(new FormData(e.currentTarget).entries());
    const payload = {
      ...raw,
      split_a: Number(raw.split_a || 0),
      split_b: Number(raw.split_b || 0),
      override_ycr_percent: Number(raw.override_ycr_percent || 0),
      c_mode_label: C_MODE_META[raw.c_mode]?.label || raw.c_mode,
      is_special_case: true,
      approval_status: 'pending_admin',
      submitted_by: profile?.employee_code || '',
    };

    const validationErr = validateSpecialCase(payload);
    if (validationErr) {
      renderCommissionView(container, {
        profile,
        perms,
        deals: safeDeals,
        selectedMonth: activeMonth,
        selectedType,
        specialFormOpen: true,
        specialError: validationErr,
        onSubmitSpecialCase,
      });
      return;
    }

    if (typeof onSubmitSpecialCase === 'function') {
      await onSubmitSpecialCase(payload);
    }
  });

  container.querySelector('#exportCsvBtn')?.addEventListener('click', () => {
    const headers = [
      'ลำดับ',
      'รหัสดีล',
      'โครงการ/ห้อง',
      'หมวดงาน',
      'มูลค่าดีล',
      'คอมบริษัท',
      'A (%)',
      'B (%)',
      'C (%)',
      '% YCR',
      'เครดิตผู้เบิก',
      'สถานะอนุมัติ',
      'เหตุผลเงื่อนไขพิเศษ',
    ];
    const lines = [headers.map(escapeCsv).join(',')];

    rows.forEach((d, idx) => {
      const calc = calcYcrDealRow(d) || {};
      const meta = DEAL_TYPE_META[d.deal_type] || { label: d.deal_type || '-' };
      const statusText = d.is_special_case
        ? d.approval_status === 'approved'
          ? 'อนุมัติพิเศษ'
          : 'รออนุมัติพิเศษ'
        : 'ตามเกณฑ์ YCR';

      lines.push(
        [
          idx + 1,
          d.deal_code || d.inv_no || '',
          d.unit_code || d.project_unit || '',
          meta.label,
          getDealValue(d),
          Number(calc.companyCommission ?? d.commission_amount ?? 0) || 0,
          Number(calc.splitA || 0),
          Number(calc.splitB || 0),
          Number(calc.splitC || 0),
          Number(calc.ycrPercent || 0),
          Number(calc.ycrCredit || 0),
          statusText,
          d.is_special_case ? d.special_reason || '' : '',
        ]
          .map(escapeCsv)
          .join(',')
      );
    });

    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `commission_${profile?.employee_code || 'user'}_${activeMonth || 'all'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });
}
