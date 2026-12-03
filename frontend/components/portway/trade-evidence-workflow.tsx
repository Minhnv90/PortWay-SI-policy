"use client";

import { useMemo, useState } from "react";

type CaseType = "shipment" | "warehouse" | "receivable";
type EvidenceStatus = "unknown" | "provided" | "counterparty" | "independent" | "missing";
const CASES: Record<CaseType, { label: string; items: string[] }> = {
  shipment: { label: "Hồ sơ lô hàng", items: ["Booking / xác nhận chỗ", "Hợp đồng vận chuyển", "Commercial invoice", "Packing list", "Vận đơn / chứng từ vận tải", "Tờ khai hải quan (nếu áp dụng)", "Biên bản giao nhận / POD", "Kiểm định hàng hóa", "Bảo hiểm hàng hóa"] },
  warehouse: { label: "Hồ sơ hàng trong kho", items: ["Phiếu nhập kho / xác nhận lưu kho", "Bảng kê tồn kho theo mã lô", "Số lượng và đơn vị tính", "Biên bản kiểm kê độc lập", "Vị trí và đơn vị lưu giữ", "Chứng từ bảo hiểm", "Tra cứu cầm cố / thế chấp / quyền của bên thứ ba", "Điều kiện xuất kho / giải phóng hàng"] },
  receivable: { label: "Hồ sơ khoản phải thu", items: ["Hợp đồng / đơn đặt hàng", "Hóa đơn", "Biên bản nghiệm thu", "Bằng chứng giao hàng / POD", "Xác nhận công nợ từ bên mua", "Điều khoản thanh toán và ngày đến hạn", "Thông báo chuyển nhượng (nếu áp dụng)", "Tra cứu tranh chấp / khấu trừ / bù trừ"] },
};
const STATUS: { value: EvidenceStatus; label: string }[] = [
  { value: "unknown", label: "Chưa kiểm tra" },
  { value: "provided", label: "Đã nhận – chưa xác minh" },
  { value: "counterparty", label: "Đối tác xác nhận" },
  { value: "independent", label: "Bên độc lập kiểm tra" },
  { value: "missing", label: "Còn thiếu / có vấn đề" },
];

export function TradeEvidenceWorkflow() {
  const [caseType, setCaseType] = useState<CaseType>("shipment");
  const [caseRef, setCaseRef] = useState("");
  const [location, setLocation] = useState("Cái Mép – Thị Vải");
  const [statuses, setStatuses] = useState<Record<string, EvidenceStatus>>({});
  const [notes, setNotes] = useState("");
  const items = CASES[caseType].items;
  const counts = useMemo(() => ({
    checked: items.filter((item) => statuses[item] === "counterparty" || statuses[item] === "independent").length,
    provided: items.filter((item) => statuses[item] === "provided").length,
    gaps: items.filter((item) => statuses[item] === "missing" || !statuses[item] || statuses[item] === "unknown").length,
  }), [items, statuses]);

  function changeType(value: CaseType) {
    setCaseType(value);
    setStatuses({});
    setNotes("");
  }

  function exportChecklist() {
    const rows = [
      ["Case reference", caseRef, "Case type", CASES[caseType].label, "Location", location],
      ["Evidence item", "Status", "Notes"],
      ...items.map((item) => [item, STATUS.find((s) => s.value === (statuses[item] ?? "unknown"))?.label ?? "Chưa kiểm tra", ""]),
      ["General notes", notes, ""],
      ["Notice", "Customer assertions and uploaded documents are not independently verified by this checklist.", ""],
    ];
    const csv = rows.map((row) => row.map((value) => '"' + String(value).replaceAll('"', '""') + '"').join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "portway-trade-evidence-checklist.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <details className="rounded-xl border bg-card px-4">
      <summary className="cursor-pointer py-3 text-sm font-semibold">Trade Asset Evidence · Hồ sơ sẵn sàng gửi đối tác</summary>
      <div lang="vi" dir="ltr" className="space-y-3 pb-4 text-sm">
        <p className="text-xs text-muted-foreground">Checklist hỗ trợ chuẩn bị hồ sơ cho doanh nghiệp logistics, kho bãi và bên có khoản phải thu. Chưa tải tệp, chưa xác minh pháp lý và chưa kết nối ngân hàng/đơn vị tài trợ.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="grid gap-1 font-medium">Loại hồ sơ
            <select value={caseType} onChange={(event) => changeType(event.target.value as CaseType)} className="min-h-11 rounded-md border bg-background px-3">
              {Object.entries(CASES).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
            </select>
          </label>
          <label className="grid gap-1 font-medium">Mã tham chiếu nội bộ (không nhập tên khách hàng)
            <input value={caseRef} onChange={(event) => setCaseRef(event.target.value.slice(0, 80))} maxLength={80} className="min-h-11 rounded-md border bg-background px-3" placeholder="Ví dụ: DEMO-CM-001" />
          </label>
          <label className="grid gap-1 font-medium sm:col-span-2">Khu vực / cảng / kho
            <input value={location} onChange={(event) => setLocation(event.target.value.slice(0, 120))} maxLength={120} className="min-h-11 rounded-md border bg-background px-3" />
          </label>
        </div>
        <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted p-3 text-center">
          <div><strong className="block text-lg tabular-nums">{counts.checked}</strong><span className="text-xs text-muted-foreground">Đã xác nhận</span></div>
          <div><strong className="block text-lg tabular-nums">{counts.provided}</strong><span className="text-xs text-muted-foreground">Đã nhận</span></div>
          <div><strong className="block text-lg tabular-nums">{counts.gaps}</strong><span className="text-xs text-muted-foreground">Chưa rõ / thiếu</span></div>
        </div>
        <div className="space-y-2">
          {items.map((item) => (
            <label key={item} className="grid gap-1 rounded-lg border p-3">
              <span className="font-medium">{item}</span>
              <select value={statuses[item] ?? "unknown"} onChange={(event) => setStatuses((current) => ({ ...current, [item]: event.target.value as EvidenceStatus }))} className="min-h-10 rounded-md border bg-background px-2">
                {STATUS.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
              </select>
            </label>
          ))}
        </div>
        <label className="grid gap-1 font-medium">Ghi chú cần xử lý
          <textarea value={notes} onChange={(event) => setNotes(event.target.value.slice(0, 1200))} maxLength={1200} rows={3} className="rounded-md border bg-background p-2 font-normal" placeholder="Chỉ ghi mã tham chiếu / vấn đề chung. Không nhập dữ liệu cá nhân, hợp đồng mật, thông tin ngân hàng hoặc bí mật." />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={exportChecklist} className="min-h-11 rounded-md bg-primary px-3 font-semibold text-primary-foreground">Xuất checklist CSV</button>
          <button type="button" onClick={() => { setStatuses({}); setNotes(""); }} className="min-h-11 rounded-md border px-3">Đặt lại trạng thái</button>
        </div>
        <p className="text-xs text-muted-foreground">Trạng thái “Đối tác xác nhận” hoặc “Bên độc lập kiểm tra” chỉ được chọn khi doanh nghiệp đã có bằng chứng tương ứng. Checklist này chạy tại trình duyệt, chưa lưu vào tài khoản hoặc D1; CSV không phải chứng thư pháp lý hay xác nhận tín dụng.</p>
      </div>
    </details>
  );
}
