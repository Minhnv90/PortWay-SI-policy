"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type CaseType = "shipment" | "warehouse" | "receivable";
type EvidenceStatus = "unknown" | "provided" | "counterparty" | "independent" | "missing";
type Workspace = { id: string; name: string; role: "owner" | "admin" | "analyst" | "sales" | "viewer" };
type SavedCase = { id: string; case_type: CaseType; case_reference: string; location: string; status: string; notes?: string; created_at: string; updated_at: string };
type SavedEvidence = { id: string; evidence_type: string; verification_status: string; issuer?: string; source_reference?: string; source_url?: string; verification_method?: string; verifier_label?: string; verified_at?: string; verification_note?: string; notes?: string };
const CASE_STATUS: { value: string; label: string }[] = [
  { value: "draft", label: "Bản nháp" },
  { value: "evidence_pending", label: "Chờ bổ sung bằng chứng" },
  { value: "under_review", label: "Đang rà soát" },
  { value: "ready_to_share", label: "Sẵn sàng chia sẻ" },
  { value: "disputed", label: "Có tranh chấp / cần làm rõ" },
  { value: "closed", label: "Đã đóng" },
];
const EVIDENCE_STATUS_LABEL: Record<string, string> = {
  not_checked: "Chưa kiểm tra", source_declared: "Đã nhận – chưa xác minh", counterparty_confirmed: "Đối tác xác nhận", independent_check_recorded: "Đã ghi nhận kiểm tra độc lập", missing: "Còn thiếu", rejected: "Bị từ chối", expired: "Hết hiệu lực",
};
const CASES: Record<CaseType, { label: string; items: string[] }> = {
  shipment: { label: "Hồ sơ lô hàng", items: ["Booking / xác nhận chỗ", "Hợp đồng vận chuyển", "Commercial invoice", "Packing list", "Vận đơn / chứng từ vận tải", "Tờ khai hải quan (nếu áp dụng)", "Biên bản giao nhận / POD", "Kiểm định hàng hóa", "Bảo hiểm hàng hóa"] },
  warehouse: { label: "Hồ sơ hàng trong kho", items: ["Phiếu nhập kho / xác nhận lưu kho", "Bảng kê tồn kho theo mã lô", "Số lượng và đơn vị tính", "Biên bản kiểm kê độc lập", "Vị trí và đơn vị lưu giữ", "Chứng từ bảo hiểm", "Tra cứu cầm cố / thế chấp / quyền của bên thứ ba", "Điều kiện xuất kho / giải phóng hàng"] },
  receivable: { label: "Hồ sơ khoản phải thu", items: ["Hợp đồng / đơn đặt hàng", "Hóa đơn", "Biên bản nghiệm thu", "Bằng chứng giao hàng / POD", "Xác nhận công nợ từ bên mua", "Điều khoản thanh toán và ngày đến hạn", "Thông báo chuyển nhượng (nếu áp dụng)", "Tra cứu tranh chấp / khấu trừ / bù trừ"] },
};
const STATUS: { value: EvidenceStatus; label: string }[] = [
  { value: "unknown", label: "Chưa kiểm tra" },
  { value: "provided", label: "Đã nhận – chưa xác minh" },
  { value: "counterparty", label: "Đối tác xác nhận" },
  { value: "independent", label: "Đã ghi nhận kiểm tra độc lập" },
  { value: "missing", label: "Còn thiếu / có vấn đề" },
];
const API_NOTICE = "Dữ liệu chỉ lưu khi đăng nhập doanh nghiệp qua Cloudflare Access và API staging đã được cấu hình.";

export function TradeEvidenceWorkflow() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspaceId, setWorkspaceId] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [cases, setCases] = useState<SavedCase[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState("");
  const [selectedCase, setSelectedCase] = useState<SavedCase | null>(null);
  const [selectedEvidence, setSelectedEvidence] = useState<SavedEvidence[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [caseStatus, setCaseStatus] = useState("draft");
  const [caseType, setCaseType] = useState<CaseType>("shipment");
  const [caseRef, setCaseRef] = useState("");
  const [location, setLocation] = useState("Cái Mép – Thị Vải");
  const [statuses, setStatuses] = useState<Record<string, EvidenceStatus>>({});
  const [notes, setNotes] = useState("");
  const [verificationMethod, setVerificationMethod] = useState("");
  const [verifierLabel, setVerifierLabel] = useState("");
  const [verifiedAt, setVerifiedAt] = useState("");
  const [verificationNote, setVerificationNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [workspaceLoadOk, setWorkspaceLoadOk] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState("Đang kiểm tra kết nối workspace…");
  const items = CASES[caseType].items;
  const activeWorkspace = workspaces.find((workspace) => workspace.id === workspaceId);
  const canWrite = !!activeWorkspace && activeWorkspace.role !== "viewer";
  const counts = useMemo(() => ({
    checked: items.filter((item) => statuses[item] === "counterparty" || statuses[item] === "independent").length,
    provided: items.filter((item) => statuses[item] === "provided").length,
    gaps: items.filter((item) => statuses[item] === "missing" || !statuses[item] || statuses[item] === "unknown").length,
  }), [items, statuses]);

  const loadCases = useCallback(async (id: string, signal?: AbortSignal) => {
    const response = await fetch("/api/trade/cases?workspace_id=" + encodeURIComponent(id), { cache: "no-store", signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Không tải được hồ sơ.");
    const nextCases = Array.isArray(data.cases) ? data.cases as SavedCase[] : [];
    setCases(nextCases);
    setSelectedCaseId((current) => nextCases.some((item) => item.id === current) ? current : "");
    setSelectedCase((current) => current && nextCases.some((item) => item.id === current.id) ? current : null);
    setSelectedEvidence((current) => nextCases.some((item) => item.id === selectedCaseId) ? current : []);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      try {
        const response = await fetch("/api/workspaces", { cache: "no-store", signal: controller.signal });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || (response.status === 401 ? "Cần đăng nhập doanh nghiệp qua Cloudflare Access." : "Workspace chưa sẵn sàng."));
        const list = Array.isArray(data.workspaces) ? data.workspaces as Workspace[] : [];
        setWorkspaceLoadOk(true);
        setWorkspaces(list);
        if (list.length) setWorkspaceId((current) => list.some((item) => item.id === current) ? current : list[0].id);
        setStatusMessage(list.length ? "Đã kết nối workspace doanh nghiệp." : "Đăng nhập hợp lệ nhưng chưa có workspace. Tạo workspace để bắt đầu.");
      } catch (error) {
        if (!controller.signal.aborted) setStatusMessage(error instanceof Error ? error.message : "Không kết nối được PORTWAY API.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!workspaceId) { setCases([]); return; }
    const controller = new AbortController();
    loadCases(workspaceId, controller.signal).catch((error) => { if (!controller.signal.aborted) setStatusMessage(error instanceof Error ? error.message : "Không tải được hồ sơ."); });
    return () => controller.abort();
  }, [workspaceId, loadCases]);

  const canManageCases = !!activeWorkspace && ["owner", "admin", "analyst"].includes(activeWorkspace.role);

  async function openCase(item: SavedCase) {
    setSelectedCaseId(item.id);
    setDetailLoading(true);
    setSelectedCase(null);
    setSelectedEvidence([]);
    try {
      const [caseResponse, evidenceResponse] = await Promise.all([
        fetch("/api/trade/cases/" + encodeURIComponent(item.id) + "?workspace_id=" + encodeURIComponent(workspaceId), { cache: "no-store" }),
        fetch("/api/trade/cases/" + encodeURIComponent(item.id) + "/evidence?workspace_id=" + encodeURIComponent(workspaceId), { cache: "no-store" }),
      ]);
      const [caseData, evidenceData] = await Promise.all([
        caseResponse.json().catch(() => ({})),
        evidenceResponse.json().catch(() => ({})),
      ]);
      if (!caseResponse.ok) throw new Error(caseData.error || "Không tải được chi tiết hồ sơ.");
      if (!evidenceResponse.ok) throw new Error(evidenceData.error || "Không tải được danh sách bằng chứng.");
      const detail = caseData.case as SavedCase;
      setSelectedCase(detail);
      setCaseStatus(detail.status || "draft");
      setSelectedEvidence(Array.isArray(evidenceData.evidence) ? evidenceData.evidence : []);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Không tải được chi tiết hồ sơ.");
      setSelectedCaseId("");
    } finally { setDetailLoading(false); }
  }

  async function updateCaseStatus() {
    if (!selectedCase || !canManageCases || saving) return;
    setSaving(true);
    try {
      const response = await fetch("/api/trade/cases/" + encodeURIComponent(selectedCase.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspace_id: workspaceId, status: caseStatus, notes: selectedCase.notes || "" }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Không cập nhật được trạng thái.");
      setSelectedCase((current) => current ? { ...current, status: data.status } : current);
      setCases((current) => current.map((item) => item.id === selectedCase.id ? { ...item, status: data.status } : item));
      setStatusMessage("Đã cập nhật trạng thái và ghi audit event.");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Không cập nhật được trạng thái.");
    } finally { setSaving(false); }
  }

  async function createWorkspace() {
    if (!workspaceName.trim() || saving) return;
    setSaving(true);
    try {
      const response = await fetch("/api/workspaces", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ display_name: workspaceName.trim() }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Không tạo được workspace.");
      const created = data.workspace as { id: string; display_name: string; role: Workspace["role"] };
      const next = [...workspaces, { id: created.id, name: created.display_name, role: created.role }];
      setWorkspaces(next);
      setWorkspaceId(created.id);
      setWorkspaceName("");
      setStatusMessage("Đã tạo workspace doanh nghiệp.");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Không tạo được workspace.");
    } finally { setSaving(false); }
  }

  function changeType(value: CaseType) {
    setCaseType(value); setStatuses({}); setNotes("");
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
    anchor.href = url; anchor.download = "portway-trade-evidence-checklist.csv"; anchor.click();
    URL.revokeObjectURL(url);
  }

  async function saveCase() {
    if (!activeWorkspace || !canWrite || !caseRef.trim() || saving) return;
    const requiresConfirmation = items.some((item) => statuses[item] === "counterparty" || statuses[item] === "independent");
    if (requiresConfirmation && (!verificationMethod.trim() || !verifiedAt || !verificationNote.trim())) {
      setStatusMessage("Bổ sung phương pháp, ngày và ghi chú xác nhận trước khi lưu trạng thái xác nhận.");
      return;
    }
    if (items.some((item) => statuses[item] === "independent") && (!verifierLabel.trim() || !["owner", "admin", "analyst"].includes(activeWorkspace.role))) {
      setStatusMessage("Ghi nhận kiểm tra độc lập cần vai trò analyst/admin/owner và tên đơn vị/người kiểm tra.");
      return;
    }
    setSaving(true);
    try {
      const evidence_items = items.map((item) => {
        const status = statuses[item] ?? "unknown";
        const needsVerification = status === "counterparty" || status === "independent";
        return {
          evidence_type: item,
          verification_status: ({ unknown: "not_checked", provided: "source_declared", counterparty: "counterparty_confirmed", independent: "independent_check_recorded", missing: "missing" } as const)[status],
          verification_method: needsVerification ? verificationMethod.trim() : "",
          verifier_label: status === "independent" ? verifierLabel.trim() : "",
          verified_at: needsVerification ? verifiedAt : "",
          verification_note: needsVerification ? verificationNote.trim() : "",
          notes: status === "missing" ? "Được đánh dấu còn thiếu/có vấn đề bởi người tạo hồ sơ." : "",
          sensitivity: "confidential",
        };
      });
      const response = await fetch("/api/trade/cases", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspace_id: workspaceId, case_type: caseType, case_reference: caseRef.trim(), location, notes, evidence_items }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Không lưu được hồ sơ.");
      setStatusMessage("Đã lưu hồ sơ và " + String(data.evidence_count ?? 0) + " dòng checklist vào workspace.");
      setCaseRef(""); setStatuses({}); setNotes("");
      await loadCases(workspaceId);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Không lưu được hồ sơ.");
    } finally { setSaving(false); }
  }

  return (
    <details className="rounded-xl border bg-card px-4">
      <summary className="cursor-pointer py-3 text-sm font-semibold">Trade Asset Evidence · Hồ sơ thương mại doanh nghiệp</summary>
      <div lang="vi" dir="ltr" className="space-y-3 pb-4 text-sm">
        <p className="text-xs text-muted-foreground">Hồ sơ được lưu theo workspace sau khi xác thực Cloudflare Access. Không tải tệp ở phiên bản này; không nhập dữ liệu cá nhân, hợp đồng mật, thông tin ngân hàng hoặc bí mật.</p>
        <p role="status" aria-live="polite" className="rounded-lg border bg-muted p-2 text-xs">{loading ? "Đang kết nối…" : statusMessage}</p>
        {workspaces.length === 0 && !loading && workspaceLoadOk && (
          <div className="grid gap-2 rounded-lg border p-3">
            <label className="grid gap-1 font-medium">Tên workspace doanh nghiệp
              <input value={workspaceName} onChange={(event) => setWorkspaceName(event.target.value.slice(0, 120))} maxLength={120} className="min-h-11 rounded-md border bg-background px-3" placeholder="Ví dụ: PortWay Logistics Demo" />
            </label>
            <button type="button" disabled={saving || !workspaceName.trim()} onClick={createWorkspace} className="min-h-11 rounded-md bg-primary px-3 font-semibold text-primary-foreground disabled:opacity-50">{saving ? "Đang tạo…" : "Tạo workspace"}</button>
            <p className="text-xs text-muted-foreground">{API_NOTICE}</p>
          </div>
        )}
        {workspaces.length === 0 && !loading && !workspaceLoadOk && <button type="button" onClick={() => window.location.reload()} className="min-h-10 rounded-md border px-3 text-xs">Thử kết nối lại</button>}\n        {workspaces.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1 font-medium">Workspace
              <select value={workspaceId} onChange={(event) => setWorkspaceId(event.target.value)} className="min-h-11 rounded-md border bg-background px-3">
                {workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name} · {workspace.role}</option>)}
              </select>
            </label>
            <div className="flex items-end text-xs text-muted-foreground">{canWrite ? "Có quyền tạo hồ sơ" : "Chỉ xem hồ sơ"}</div>
          </div>
        )}
        {workspaceId && (
          <section className="space-y-2 rounded-lg border p-3">
            <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Hồ sơ đã lưu ({cases.length})</h3><span className="text-xs text-muted-foreground">Chọn để xem chi tiết</span></div>
            {cases.length ? <ul className="space-y-1">{cases.map((item) => <li key={item.id} className="border-b py-2 last:border-0"><button type="button" aria-pressed={selectedCaseId === item.id} onClick={() => void openCase(item)} className={"flex min-h-10 w-full flex-wrap items-center justify-between gap-2 rounded-md px-2 text-left " + (selectedCaseId === item.id ? "bg-muted" : "hover:bg-muted/60")}><span className="font-medium">{item.case_reference} · {CASES[item.case_type].label}</span><span className="text-xs text-muted-foreground">{CASE_STATUS.find((status) => status.value === item.status)?.label || item.status}</span></button></li>)}</ul> : <p className="text-xs text-muted-foreground">Chưa có hồ sơ trong workspace này.</p>}
            {selectedCaseId && <div className="space-y-3 rounded-lg border bg-background p-3" aria-live="polite">
              <h4 className="font-semibold">Chi tiết hồ sơ</h4>
              {detailLoading && <p className="text-xs text-muted-foreground">Đang tải chi tiết…</p>}
              {selectedCase && <>
                <div className="grid gap-1 text-xs sm:grid-cols-2"><p><strong>Mã:</strong> {selectedCase.case_reference}</p><p><strong>Khu vực:</strong> {selectedCase.location || "Chưa khai báo"}</p><p><strong>Loại:</strong> {CASES[selectedCase.case_type].label}</p><p><strong>Cập nhật:</strong> {selectedCase.updated_at || "—"}</p></div>
                <div className="flex flex-wrap items-end gap-2"><label className="grid min-w-48 flex-1 gap-1 text-xs font-medium">Trạng thái hồ sơ<select value={caseStatus} onChange={(event) => setCaseStatus(event.target.value)} disabled={!canManageCases} className="min-h-10 rounded-md border bg-background px-2">{CASE_STATUS.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}</select></label>{canManageCases && <button type="button" disabled={saving || caseStatus === selectedCase.status} onClick={() => void updateCaseStatus()} className="min-h-10 rounded-md bg-primary px-3 font-semibold text-primary-foreground disabled:opacity-50">{saving ? "Đang lưu…" : "Cập nhật trạng thái"}</button>}</div>
                <div className="space-y-2"><p className="text-sm font-semibold">Bằng chứng / checklist ({selectedEvidence.length})</p>{selectedEvidence.length ? selectedEvidence.map((evidence) => <div key={evidence.id} className="rounded-md border p-2 text-xs"><div className="flex flex-wrap justify-between gap-2"><strong>{evidence.evidence_type}</strong><span className="text-muted-foreground">{EVIDENCE_STATUS_LABEL[evidence.verification_status] || evidence.verification_status}</span></div>{evidence.issuer && <p>Đơn vị phát hành: {evidence.issuer}</p>}{evidence.source_reference && <p>Mã tham chiếu: {evidence.source_reference}</p>}{evidence.verification_method && <p>Phương pháp: {evidence.verification_method}</p>}{evidence.verifier_label && <p>Người/đơn vị kiểm tra: {evidence.verifier_label}</p>}{evidence.verified_at && <p>Ngày ghi nhận: {evidence.verified_at}</p>}{evidence.verification_note && <p>Ghi chú: {evidence.verification_note}</p>}{evidence.source_url && <a className="break-all text-primary underline" href={evidence.source_url} target="_blank" rel="noreferrer">Mở nguồn tham chiếu</a>}</div>) : <p className="text-xs text-muted-foreground">Chưa có dòng bằng chứng.</p>}</div>
                <p className="text-xs text-muted-foreground">Trạng thái và ghi chú là dữ liệu quy trình; không phải xác nhận pháp lý, chứng thư sở hữu hoặc chứng nhận tính xác thực của tài liệu.</p>
              </>}
            </div>}
          </section>
        )}
        {activeWorkspace && canWrite && (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="grid gap-1 font-medium">Loại hồ sơ
                <select value={caseType} onChange={(event) => changeType(event.target.value as CaseType)} className="min-h-11 rounded-md border bg-background px-3">
                  {Object.entries(CASES).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
                </select>
              </label>
              <label className="grid gap-1 font-medium">Mã tham chiếu nội bộ
                <input value={caseRef} onChange={(event) => setCaseRef(event.target.value.slice(0, 80))} maxLength={80} className="min-h-11 rounded-md border bg-background px-3" placeholder="Ví dụ: DEMO-CM-001" />
              </label>
              <label className="grid gap-1 font-medium sm:col-span-2">Khu vực / cảng / kho
                <input value={location} onChange={(event) => setLocation(event.target.value.slice(0, 160))} maxLength={160} className="min-h-11 rounded-md border bg-background px-3" />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted p-3 text-center">
              <div><strong className="block text-lg tabular-nums">{counts.checked}</strong><span className="text-xs text-muted-foreground">Có xác nhận khai báo</span></div>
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
            {counts.checked > 0 && (
              <div className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2">
                <label className="grid gap-1 font-medium">Phương pháp xác nhận
                  <input value={verificationMethod} onChange={(event) => setVerificationMethod(event.target.value.slice(0, 240))} maxLength={240} className="min-h-10 rounded-md border bg-background px-2" />
                </label>
                <label className="grid gap-1 font-medium">Ngày xác nhận
                  <input type="date" value={verifiedAt} onChange={(event) => setVerifiedAt(event.target.value)} className="min-h-10 rounded-md border bg-background px-2" />
                </label>
                {items.some((item) => statuses[item] === "independent") && <label className="grid gap-1 font-medium sm:col-span-2">Đơn vị/người kiểm tra độc lập
                  <input value={verifierLabel} onChange={(event) => setVerifierLabel(event.target.value.slice(0, 160))} maxLength={160} className="min-h-10 rounded-md border bg-background px-2" />
                </label>}
                <label className="grid gap-1 font-medium sm:col-span-2">Ghi chú / mã tham chiếu bằng chứng
                  <textarea value={verificationNote} onChange={(event) => setVerificationNote(event.target.value.slice(0, 1000))} maxLength={1000} rows={2} className="rounded-md border bg-background p-2 font-normal" />
                </label>
              </div>
            )}
            <label className="grid gap-1 font-medium">Ghi chú xử lý
              <textarea value={notes} onChange={(event) => setNotes(event.target.value.slice(0, 1200))} maxLength={1200} rows={3} className="rounded-md border bg-background p-2 font-normal" placeholder="Không nhập dữ liệu cá nhân hoặc bí mật." />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={saving || !caseRef.trim()} onClick={saveCase} className="min-h-11 rounded-md bg-primary px-3 font-semibold text-primary-foreground disabled:opacity-50">{saving ? "Đang lưu…" : "Lưu hồ sơ vào D1"}</button>
              <button type="button" onClick={exportChecklist} className="min-h-11 rounded-md border px-3">Xuất checklist CSV</button>
              <button type="button" onClick={() => { setStatuses({}); setNotes(""); }} className="min-h-11 rounded-md border px-3">Đặt lại</button>
            </div>
          </>
        )}
        <p className="text-xs text-muted-foreground">“Đối tác xác nhận” và “Đã ghi nhận kiểm tra độc lập” là khai báo kèm phương pháp/ngày/người ghi nhận; PORTWAY không tự xác minh sự thật. Chưa có upload tệp, quét mã độc, ký số, chứng thư pháp lý, xác nhận tín dụng hay kết nối ngân hàng.</p>
      </div>
    </details>
  );
}
