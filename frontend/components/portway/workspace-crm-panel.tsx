"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

type Workspace = { id: string; name: string; role: string };
type Zone = { zone_key: string; display_name: string };
type Organization = { id: string; legal_name: string; verification_status: string };
type Lead = { id: string; organization_name: string; target_service: string; status: string };
const field = "min-h-11 w-full rounded-lg border bg-background px-3 text-sm";
const button = "min-h-11 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-50";
const outline = "min-h-11 rounded-lg border px-3 text-sm font-medium disabled:opacity-50";

export function WorkspaceCrmPanel() {
  const [workspaces,setWorkspaces]=useState<Workspace[]>([]);
  const [zones,setZones]=useState<Zone[]>([]);
  const [workspaceId,setWorkspaceId]=useState("");
  const [zoneKey,setZoneKey]=useState("");
  const [organizations,setOrganizations]=useState<Organization[]>([]);
  const [leads,setLeads]=useState<Lead[]>([]);
  const [legalName,setLegalName]=useState("");
  const [website,setWebsite]=useState("");
  const [organizationId,setOrganizationId]=useState("");
  const [targetService,setTargetService]=useState("Vận tải biển");
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");

  const loadRows=useCallback(async(id:string,zone:string)=>{
    if(!id||!zone){setOrganizations([]);setLeads([]);return;}
    const query="workspace_id="+encodeURIComponent(id)+"&zone_key="+encodeURIComponent(zone);
    const [orgResponse,leadResponse]=await Promise.all([
      fetch("/api/organizations?"+query,{cache:"no-store"}),
      fetch("/api/leads?"+query,{cache:"no-store"})
    ]);
    const [orgData,leadData]=await Promise.all([
      orgResponse.json().catch(()=>({})),leadResponse.json().catch(()=>({}))
    ]);
    if(!orgResponse.ok)throw new Error(orgData.error||"Không tải được danh bạ doanh nghiệp.");
    if(!leadResponse.ok)throw new Error(leadData.error||"Không tải được cơ hội kinh doanh.");
    setOrganizations(Array.isArray(orgData.organizations)?orgData.organizations:[]);
    setLeads(Array.isArray(leadData.leads)?leadData.leads:[]);
  },[]);

  const loadZones=useCallback(async(id:string)=>{
    const response=await fetch("/api/workspace/zones?workspace_id="+encodeURIComponent(id),{cache:"no-store"});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||"Không tải được vùng dữ liệu.");
    return (Array.isArray(data.zones)?data.zones:[]) as Zone[];
  },[]);

  useEffect(()=>{
    let active=true;
    async function init(){
      try{
        const response=await fetch("/api/workspaces",{cache:"no-store"});
        const data=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(data.error||"Cần đăng nhập doanh nghiệp qua Cloudflare Access.");
        const rows=Array.isArray(data.workspaces)?data.workspaces:[];
        if(!active)return;
        setWorkspaces(rows);
        const selected=rows[0];
        if(selected){
          setWorkspaceId(selected.id);
          const available=await loadZones(selected.id);
          if(!active)return;
          setZones(available);
          setZoneKey(available.find(z=>z.zone_key==="default")?.zone_key||available[0]?.zone_key||"");
        }
      }catch(e){if(active)setError(e instanceof Error?e.message:"Không thể kết nối.");}
    }
    void init();
    return ()=>{active=false;};
  },[loadZones]);

  useEffect(()=>{
    if(!workspaceId||!zoneKey)return;
    void loadRows(workspaceId,zoneKey).catch(e=>setError(e instanceof Error?e.message:"Không tải được CRM."));
  },[workspaceId,zoneKey,loadRows]);

  async function selectWorkspace(id:string){
    setWorkspaceId(id);setZoneKey("");setOrganizations([]);setLeads([]);setError("");
    try{
      const available=await loadZones(id);
      setZones(available);
      setZoneKey(available.find(z=>z.zone_key==="default")?.zone_key||available[0]?.zone_key||"");
    }catch(e){setError(e instanceof Error?e.message:"Không tải được vùng dữ liệu.");}
  }

  async function createOrganization(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!workspaceId||!zoneKey||!legalName.trim())return;
    setBusy(true);setError("");setNotice("");
    try{
      const response=await fetch("/api/organizations",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({workspace_id:workspaceId,zone_key:zoneKey,legal_name:legalName.trim(),website:website.trim(),verification_status:"unverified"})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error||"Không tạo được hồ sơ tổ chức.");
      setLegalName("");setWebsite("");setNotice("Đã lưu tổ chức ở trạng thái chưa xác minh.");await loadRows(workspaceId,zoneKey);
    }catch(e){setError(e instanceof Error?e.message:"Không thể lưu tổ chức.");}
    finally{setBusy(false);}
  }

  async function createLead(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!workspaceId||!zoneKey||!organizationId||!targetService.trim())return;
    setBusy(true);setError("");setNotice("");
    try{
      const response=await fetch("/api/leads",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({workspace_id:workspaceId,zone_key:zoneKey,organization_id:organizationId,target_service:targetService.trim()})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error||"Không tạo được cơ hội.");
      setNotice("Đã lưu cơ hội kinh doanh.");await loadRows(workspaceId,zoneKey);
    }catch(e){setError(e instanceof Error?e.message:"Không thể lưu cơ hội.");}
    finally{setBusy(false);}
  }

  return <details className="rounded-xl border bg-card px-4">
    <summary className="cursor-pointer py-3 text-sm font-semibold">CRM · Danh bạ tổ chức và cơ hội kinh doanh</summary>
    <div className="space-y-3 pb-4 text-sm">
      <p className="text-muted-foreground">Dữ liệu được giới hạn theo Workspace và Zone. Hồ sơ tổ chức mặc định chưa xác minh; không tự kết luận pháp nhân đủ điều kiện giao dịch.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={outline} disabled={busy} onClick={()=>void loadRows(workspaceId,zoneKey).catch(e=>setError(e instanceof Error?e.message:"Không tải được CRM."))}>Làm mới</button>
        {!!workspaces.length&&<select aria-label="Workspace doanh nghiệp" className={field+" max-w-sm"} value={workspaceId} onChange={e=>void selectWorkspace(e.target.value)}>{workspaces.map(w=><option key={w.id} value={w.id}>{w.name} · {w.role}</option>)}</select>}
        {!!zones.length&&<select aria-label="Zone dữ liệu CRM" className={field+" max-w-sm"} value={zoneKey} onChange={e=>setZoneKey(e.target.value)}>{zones.map(z=><option key={z.zone_key} value={z.zone_key}>{z.display_name||z.zone_key}</option>)}</select>}
      </div>
      {!workspaces.length&&<p className="rounded-lg border p-3">Chưa có Workspace doanh nghiệp. Tạo Workspace trong mục RFQ trước, sau đó quay lại CRM.</p>}
      {!!workspaceId&&!!zoneKey&&<>
        <form onSubmit={createOrganization} className="space-y-2 rounded-lg border p-3">
          <h3 className="font-semibold">Thêm tổ chức</h3>
          <input className={field} maxLength={200} placeholder="Tên pháp nhân / tổ chức" value={legalName} onChange={e=>setLegalName(e.target.value)} required/>
          <input className={field} maxLength={300} type="url" placeholder="Website công khai (nếu có)" value={website} onChange={e=>setWebsite(e.target.value)}/>
          <button className={button} disabled={busy||!legalName.trim()}>Lưu hồ sơ chưa xác minh</button>
        </form>
        <div className="space-y-1">
          <h3 className="font-semibold">Danh bạ ({organizations.length})</h3>
          {organizations.map(org=><div key={org.id} className="flex flex-wrap justify-between gap-2 rounded-lg border p-2"><span>{org.legal_name}</span><span className="text-xs text-muted-foreground">{org.verification_status}</span></div>)}
        </div>
        <form onSubmit={createLead} className="space-y-2 rounded-lg border p-3">
          <h3 className="font-semibold">Tạo cơ hội kinh doanh</h3>
          <select className={field} value={organizationId} onChange={e=>setOrganizationId(e.target.value)} required>
            <option value="">Chọn tổ chức trong Zone</option>
            {organizations.map(org=><option key={org.id} value={org.id}>{org.legal_name}</option>)}
          </select>
          <input className={field} maxLength={300} value={targetService} onChange={e=>setTargetService(e.target.value)} required/>
          <button className={button} disabled={busy||!organizationId}>Lưu cơ hội</button>
        </form>
        <div className="space-y-1">
          <h3 className="font-semibold">Cơ hội ({leads.length})</h3>
          {leads.map(lead=><div key={lead.id} className="rounded-lg border p-2"><strong>{lead.organization_name}</strong><p className="text-xs text-muted-foreground">{lead.target_service} · {lead.status}</p></div>)}
        </div>
      </>}
      {notice&&<p role="status" className="rounded-lg bg-muted p-2">{notice}</p>}
      {error&&<p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-2">{error}</p>}
    </div>
  </details>;
}
