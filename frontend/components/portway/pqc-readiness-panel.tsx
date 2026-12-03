"use client";

import { useMemo, useState } from "react";

const domains = [
  { id:"inventory", name:"Kiểm kê mật mã", hint:"RSA, ECC, TLS, PKI, chữ ký firmware, HSM/KMS, API và thư viện" },
  { id:"data", name:"Dữ liệu dài hạn", hint:"Độ nhạy, thời hạn bảo mật, lưu trữ, sao lưu và rủi ro harvest-now-decrypt-later" },
  { id:"vendor", name:"Nhà cung cấp", hint:"Chủ sở hữu, CBOM, roadmap, phiên bản, khu vực, phụ thuộc và cam kết" },
  { id:"pqc", name:"Chuẩn PQC", hint:"ML-KEM (FIPS 203), ML-DSA (FIPS 204), SLH-DSA (FIPS 205), profile và kiểm định" },
  { id:"agility", name:"Crypto agility", hint:"Hybrid, đàm phán thuật toán, xoay khóa, tương thích, rollback và hiệu năng" },
  { id:"operations", name:"Vận hành & kiểm thử", hint:"Staging, giám sát, ứng phó, cập nhật firmware, hợp đồng và rà soát định kỳ" },
] as const;

const scale = [
  "0 · Chưa rõ / không có bằng chứng",
  "1 · Đã nhận diện rủi ro",
  "2 · Có kế hoạch và người phụ trách",
  "3 · Đã thử nghiệm có bằng chứng",
  "4 · Đã vận hành trong phạm vi xác định",
];

export function PqcReadinessPanel() {
  const [vendor,setVendor]=useState("");
  const [scope,setScope]=useState("");
  const [scores,setScores]=useState<Record<string,string>>({});
  const [evidence,setEvidence]=useState<Record<string,string>>({});
  const [note,setNote]=useState("");
  const [show,setShow]=useState(false);
  const total=useMemo(()=>domains.reduce((n,d)=>n+(scores[d.id]===""||scores[d.id]===undefined?0:Number(scores[d.id])),0),[scores]);
  const completed=domains.filter(d=>scores[d.id]!==undefined&&scores[d.id]!=="").length;
  const percent=domains.length?Math.round(total/(domains.length*4)*100):0;
  const criticalUnknown=domains.some(d=>["inventory","pqc","vendor"].includes(d.id)&&(scores[d.id]==="0"||scores[d.id]===undefined||scores[d.id]===""));
  function exportCsv(){
    const rows=[["Vendor","Scope","Domain","Score","Evidence","Notes"],...domains.map(d=>[vendor,scope,d.name,scores[d.id]??"unknown",evidence[d.id]??"",note])];
    const csv=rows.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download="portway-pqc-readiness.csv";a.click();URL.revokeObjectURL(url);
  }
  return <section className="rounded-xl border bg-card p-4 space-y-3">
    <button type="button" className="flex w-full items-center justify-between text-left font-semibold" onClick={()=>setShow(v=>!v)} aria-expanded={show}>
      <span>🔐 PQC Supply Chain Readiness · Đánh giá nhà cung cấp</span><span>{show?"Thu gọn":"Mở đánh giá"}</span>
    </button>
    {show&&<div className="space-y-4 text-sm">
      <p className="text-muted-foreground">Bảng sàng lọc dựa trên bằng chứng. Điểm số không phải chứng nhận an toàn hậu lượng tử hay kiểm toán mật mã. Không có bằng chứng được tính là chưa rõ, không phải an toàn.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="space-y-1">Nhà cung cấp / hệ thống<input className="w-full rounded-md border bg-background p-2" maxLength={160} value={vendor} onChange={e=>setVendor(e.target.value)} placeholder="Tên doanh nghiệp / dịch vụ"/></label>
        <label className="space-y-1">Phạm vi / phiên bản / khu vực<input className="w-full rounded-md border bg-background p-2" maxLength={240} value={scope} onChange={e=>setScope(e.target.value)} placeholder="Ví dụ: Cloud, region, product version"/></label>
      </div>
      <div className="rounded-lg bg-muted p-3 space-y-1">
        <div className="flex justify-between gap-2"><strong>Điểm sàng lọc</strong><strong>{total}/{domains.length*4} · {percent}%</strong></div>
        <div className="h-2 overflow-hidden rounded-full bg-background"><div className="h-full bg-primary" style={{width:percent+"%"}}/></div>
        <p className="text-xs text-muted-foreground">{completed}/{domains.length} lĩnh vực đã chấm điểm · {criticalUnknown?"Còn điểm mù quan trọng ở kiểm kê / PQC / nhà cung cấp.":"Không có điểm 0 hoặc chưa chấm trong ba nhóm trọng yếu; vẫn cần kiểm tra bằng chứng."}</p>
      </div>
      {domains.map(d=><div key={d.id} className="space-y-2 rounded-lg border p-3">
        <div className="font-semibold">{d.name}</div><p className="text-xs text-muted-foreground">{d.hint}</p>
        <select aria-label={"Điểm "+d.name} className="w-full rounded-md border bg-background p-2" value={scores[d.id]??""} onChange={e=>setScores(old=>({...old,[d.id]:e.target.value}))}>
          <option value="">Chưa đánh giá</option>{scale.map((s,i)=><option key={i} value={i}>{s}</option>)}
        </select>
        <input aria-label={"Bằng chứng "+d.name} className="w-full rounded-md border bg-background p-2" maxLength={500} value={evidence[d.id]??""} onChange={e=>setEvidence(old=>({...old,[d.id]:e.target.value}))} placeholder="URL tài liệu / mã bằng chứng / phiên bản (không nhập bí mật)"/>
      </div>)}
      <label className="block space-y-1">Ghi chú / điểm cần làm rõ<textarea className="w-full rounded-md border bg-background p-2" rows={3} maxLength={2000} value={note} onChange={e=>setNote(e.target.value)} placeholder="Ghi rõ điểm chưa xác minh, phụ thuộc hoặc mốc cần nhà cung cấp trả lời"/></label>
      <div className="flex flex-wrap gap-2"><button type="button" className="rounded-md bg-primary px-3 py-2 font-medium text-primary-foreground" onClick={exportCsv}>Xuất bảng CSV</button><button type="button" className="rounded-md border px-3 py-2" onClick={()=>{setScores({});setEvidence({});setNote("");}}>Xóa đánh giá</button></div>
      <p className="text-xs text-muted-foreground">Bản thử nghiệm hiện xuất CSV trên thiết bị, chưa lưu vào D1 hoặc hồ sơ doanh nghiệp. Không nhập API key, khóa riêng, thông tin khách hàng hay tài liệu mật.</p>
    </div>}
  </section>;
}
