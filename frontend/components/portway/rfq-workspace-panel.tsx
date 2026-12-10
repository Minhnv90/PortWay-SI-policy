"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

type Workspace = { id: string; name: string; role: string };
type Rfq = { id: string; reference_code: string; title: string; origin: string; destination: string; status: string };
type Zone = { zone_key: string; display_name: string };
const field = "min-h-11 w-full rounded-lg border bg-background px-3 text-sm";
const button = "min-h-11 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-50";
const outline = "min-h-11 rounded-lg border px-3 text-sm font-medium disabled:opacity-50";

export function RfqWorkspacePanel() {
  const [workspaces,setWorkspaces]=useState<Workspace[]>([]);
  const [workspaceId,setWorkspaceId]=useState("");
  const [zones,setZones]=useState<Zone[]>([]);
  const [zoneKey,setZoneKey]=useState("");
  const [rfqs,setRfqs]=useState<Rfq[]>([]);
  const [workspaceName,setWorkspaceName]=useState("");
  const [title,setTitle]=useState("");
  const [origin,setOrigin]=useState("Cái Mép – Thị Vải");
  const [destination,setDestination]=useState("");
  const [service,setService]=useState("Vận tải biển");
  const [provider,setProvider]=useState("");
  const [total,setTotal]=useState("");
  const [quoteTarget,setQuoteTarget]=useState("");
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");

  const loadZones=useCallback(async(id:string)=>{
    if(!id){setZones([]);return [];}
    const response=await fetch("/api/workspace/zones?workspace_id="+encodeURIComponent(id),{cache:"no-store"});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.error||"Không tải được vùng làm việc.");
    const rows=Array.isArray(data.zones)?data.zones:[];
    setZones(rows);
    return rows as Zone[];
  },[]);

  const loadRfqs=useCallback(async(id:string,zone:string)=>{
    if(!id||!zone){setRfqs([]);return;}
    const response=await fetch("/api/rfqs?workspace_id="+encodeURIComponent(id)+"&zone_key="+encodeURIComponent(zone),{cache:"no-store"});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.error||"Không tải được yêu cầu báo giá.");
    setRfqs(Array.isArray(data.rfqs)?data.rfqs:[]);
  },[]);

  const refresh=useCallback(async()=>{
    setBusy(true);setError("");setNotice("");
    try{
      const response=await fetch("/api/workspaces",{cache:"no-store"});
      const data=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(data.error||"Cần đăng nhập doanh nghiệp qua Cloudflare Access.");
      const rows=Array.isArray(data.workspaces)?data.workspaces:[];
      setWorkspaces(rows);
      const current=rows.find((x:Workspace)=>x.id===workspaceId)||rows[0];
      setWorkspaceId(current?.id||"");
      if(current){
        const availableZones=await loadZones(current.id);
        const selected=availableZones.find((z:Zone)=>z.zone_key===zoneKey)||availableZones.find((z:Zone)=>z.zone_key==="default")||availableZones[0];
        setZoneKey(selected?.zone_key||"");
        if(selected) await loadRfqs(current.id,selected.zone_key); else setRfqs([]);
      } else { setZones([]);setZoneKey("");setRfqs([]); }
    }catch(e){setError(e instanceof Error?e.message:"Không thể kết nối.");}
    finally{setBusy(false);}
  },[loadRfqs,loadZones,workspaceId,zoneKey]);

  useEffect(()=>{void refresh();},[refresh]); // initial enterprise workspace discovery

  async function createWorkspace(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!workspaceName.trim())return;
    setBusy(true);setError("");setNotice("");
    try{
      const response=await fetch("/api/workspaces",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({display_name:workspaceName.trim()})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error||"Không tạo được workspace.");
      setWorkspaceName("");setNotice("Đã tạo không gian doanh nghiệp.");await refresh();
    }catch(e){setError(e instanceof Error?e.message:"Không thể tạo workspace.");}
    finally{setBusy(false);}
  }

  async function createRfq(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();if(!workspaceId||!title.trim()||!destination.trim())return;
    setBusy(true);setError("");setNotice("");
    try{
      const response=await fetch("/api/rfqs",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({workspace_id:workspaceId,zone_key:zoneKey,title:title.trim(),origin:origin.trim(),destination:destination.trim(),items:[{service_category:service,scope_description:"Yêu cầu doanh nghiệp xác nhận phạm vi dịch vụ"}]})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error||"Không tạo được RFQ.");
      setTitle("");setDestination("");setNotice("Đã lưu RFQ "+(data.rfq?.reference_code||"")+" ở trạng thái nháp. Chưa gửi cho nhà cung cấp.");
      await loadRfqs(workspaceId,zoneKey);
    }catch(e){setError(e instanceof Error?e.message:"Không thể tạo RFQ.");}
    finally{setBusy(false);}
  }

  async function approve(id:string){
    if(!workspaceId)return;
    setBusy(true);setError("");setNotice("");
    try{
      const response=await fetch("/api/rfqs/"+encodeURIComponent(id)+"/approve",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({workspace_id:workspaceId,zone_key:zoneKey})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error||"Không duyệt được RFQ.");
      setNotice("Đã ghi nhận phê duyệt nội bộ. Không có email hay yêu cầu nào được gửi ra ngoài.");
      await loadRfqs(workspaceId,zoneKey);
    }catch(e){setError(e instanceof Error?e.message:"Không thể phê duyệt.");}
    finally{setBusy(false);}
  }

  async function addQuote(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();if(!workspaceId||!quoteTarget||!provider.trim()||!total.trim())return;
    const numeric=Number(total);
    if(!Number.isFinite(numeric)||numeric<0){setError("Tổng báo giá phải là số không âm.");return;}
    setBusy(true);setError("");setNotice("");
    try{
      const response=await fetch("/api/rfqs/"+encodeURIComponent(quoteTarget)+"/quotes",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({workspace_id:workspaceId,zone_key:zoneKey,provider_name:provider.trim(),currency:"VND",total_amount:numeric})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error||"Không lưu được báo giá.");
      setProvider("");setTotal("");setQuoteTarget("");setNotice("Đã lưu báo giá đầu vào. Cần đối chiếu điều kiện, phụ phí và hiệu lực trước khi so sánh.");
    }catch(e){setError(e instanceof Error?e.message:"Không thể lưu báo giá.");}
    finally{setBusy(false);}
  }

  return <details className="rounded-xl border bg-card px-4">
    <summary className="cursor-pointer py-3 text-sm font-semibold">RFQ · Quản lý yêu cầu và báo giá doanh nghiệp</summary>
    <div className="space-y-3 pb-4 text-sm">
      <p className="text-muted-foreground">Dùng Cloudflare Access và workspace doanh nghiệp. RFQ mới chỉ lưu nháp; phê duyệt chỉ ghi nhận nội bộ, không tự gửi yêu cầu hay đặt chỗ.</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={outline} onClick={()=>void refresh()} disabled={busy}>Làm mới</button>
        {workspaces.length>0&&<select aria-label="Không gian doanh nghiệp" className={field+" max-w-sm"} value={workspaceId} onChange={async e=>{const id=e.target.value;setWorkspaceId(id);setError("");try{const available=await loadZones(id);const selected=available.find((z:Zone)=>z.zone_key==="default")||available[0];setZoneKey(selected?.zone_key||"");if(selected)await loadRfqs(id,selected.zone_key);else setRfqs([]);}catch(x){setError(x instanceof Error?x.message:"Lỗi tải dữ liệu.");}}}>
          {workspaces.map(w=><option key={w.id} value={w.id}>{w.name} · {w.role}</option>)}
        </select>}
      </div>
      {!workspaces.length&&<form onSubmit={createWorkspace} className="space-y-2 rounded-lg border p-3">
        <p className="font-medium">Chưa có workspace doanh nghiệp</p>
        <input className={field} maxLength={120} placeholder="Tên doanh nghiệp / workspace" value={workspaceName} onChange={e=>setWorkspaceName(e.target.value)} required/>
        <button className={button} disabled={busy||!workspaceName.trim()}>Tạo workspace</button>
      </form>}
      {!!workspaceId&&zones.length>0&&<label className="block space-y-1 text-xs text-muted-foreground">Vùng dữ liệu<select aria-label="Vùng dữ liệu" className={field} value={zoneKey} onChange={async e=>{const value=e.target.value;setZoneKey(value);setError("");try{await loadRfqs(workspaceId,value);}catch(x){setError(x instanceof Error?x.message:"Lỗi tải dữ liệu.");}}}>{zones.map(z=><option key={z.zone_key} value={z.zone_key}>{z.display_name||z.zone_key}</option>)}</select></label>}
      {!!workspaceId&&!!zoneKey&&<form onSubmit={createRfq} className="space-y-2 rounded-lg border p-3">
        <h3 className="font-semibold">Tạo yêu cầu báo giá mới</h3>
        <input className={field} maxLength={200} placeholder="Tên lô hàng / yêu cầu dịch vụ" value={title} onChange={e=>setTitle(e.target.value)} required/>
        <div className="grid gap-2 sm:grid-cols-2">
          <input className={field} maxLength={200} aria-label="Điểm đi" value={origin} onChange={e=>setOrigin(e.target.value)} required/>
          <input className={field} maxLength={200} placeholder="Điểm đến" value={destination} onChange={e=>setDestination(e.target.value)} required/>
        </div>
        <select className={field} value={service} onChange={e=>setService(e.target.value)}>
          <option>Vận tải biển</option><option>Vận tải đường bộ</option><option>Sà lan / thủy nội địa</option><option>Kho bãi</option><option>Hải quan / chứng từ</option><option>Đa phương thức</option>
        </select>
        <button className={button} disabled={busy||!title.trim()||!destination.trim()}>Lưu RFQ nháp</button>
      </form>}
      {!!rfqs.length&&<div className="space-y-2">
        <h3 className="font-semibold">Yêu cầu đã lưu ({rfqs.length})</h3>
        {rfqs.map(r=><article key={r.id} className="space-y-2 rounded-lg border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><strong>{r.reference_code}</strong><span className="rounded-full bg-muted px-2 py-1 text-xs">{r.status}</span></div>
          <p>{r.title}</p><p className="text-xs text-muted-foreground">{r.origin} → {r.destination}</p>
          <div className="flex flex-wrap gap-2">
            {(workspaces.find(w=>w.id===workspaceId)?.role==="owner"||workspaces.find(w=>w.id===workspaceId)?.role==="admin")&&r.status==="draft"&&<button type="button" className={outline} disabled={busy} onClick={()=>void approve(r.id)}>Duyệt nội bộ</button>}
            <button type="button" className={outline} disabled={busy} onClick={()=>{setQuoteTarget(r.id);setError("");}}>Nhập báo giá</button>
          </div>
        </article>)}
      </div>}
      {quoteTarget&&<form onSubmit={addQuote} className="space-y-2 rounded-lg border p-3">
        <h3 className="font-semibold">Ghi nhận báo giá</h3>
        <input className={field} placeholder="Tên nhà cung cấp" maxLength={200} value={provider} onChange={e=>setProvider(e.target.value)} required/>
        <input className={field} type="number" min="0" step="0.01" placeholder="Tổng giá VND" value={total} onChange={e=>setTotal(e.target.value)} required/>
        <div className="flex gap-2"><button className={button} disabled={busy}>Lưu báo giá</button><button type="button" className={outline} onClick={()=>setQuoteTarget("")}>Hủy</button></div>
      </form>}
      {notice&&<p role="status" className="rounded-lg bg-muted p-2 text-sm">{notice}</p>}
      {error&&<p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-2 text-sm">{error}</p>}
    </div>
  </details>;
}
