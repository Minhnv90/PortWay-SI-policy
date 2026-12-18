// PORTWAY TRUST CONNECT — staging-only mock adapter.
// No VNeID access, no personal data collection, no credential storage.
// A real provider adapter must be separately authorized and security-reviewed.

export function evaluateTrustRequest(input = {}) {
  const now = Number.isFinite(input.now) ? input.now : Date.now();
  if (input.consent !== true) {
    return { status: "DENIED", code: "CONSENT_REQUIRED", message: "Chưa có sự đồng ý hợp lệ." };
  }
  if (input.apiStatus !== "ok") {
    return { status: "UNAVAILABLE", code: "PROVIDER_UNAVAILABLE", message: "Nhà cung cấp không phản hồi; không thể xác minh." };
  }
  if (input.representativeAuthorized !== true) {
    return { status: "DENIED", code: "REPRESENTATIVE_NOT_AUTHORIZED", message: "Chưa xác minh được quyền đại diện." };
  }
  const expiry = Date.parse(input.authorizationExpiresAt || "");
  if (!Number.isFinite(expiry) || expiry <= now) {
    return { status: "DENIED", code: "AUTHORIZATION_EXPIRED", message: "Ủy quyền không hợp lệ hoặc đã hết hạn." };
  }
  if (input.signatureValid !== true) {
    return { status: "REVIEW_REQUIRED", code: "SIGNATURE_NOT_VERIFIED", message: "Chữ ký chưa được nhà cung cấp xác minh." };
  }
  return { status: "MOCK_PASS", code: "MOCK_ONLY", message: "Kịch bản mô phỏng đạt; không phải xác minh danh tính/chữ ký thật." };
}

export function runTrustConnectMockSuite(now = Date.now()) {
  const future = new Date(now + 60_000).toISOString();
  const base = { consent: true, apiStatus: "ok", representativeAuthorized: true,
    authorizationExpiresAt: future, signatureValid: true, now };
  const cases = [
    ["Consent absent", { ...base, consent: false }, "CONSENT_REQUIRED"],
    ["Provider unavailable", { ...base, apiStatus: "down" }, "PROVIDER_UNAVAILABLE"],
    ["Representative unauthorized", { ...base, representativeAuthorized: false }, "REPRESENTATIVE_NOT_AUTHORIZED"],
    ["Authorization expired", { ...base, authorizationExpiresAt: new Date(now - 1).toISOString() }, "AUTHORIZATION_EXPIRED"],
    ["Signature not verified", { ...base, signatureValid: false }, "SIGNATURE_NOT_VERIFIED"],
    ["Valid mock path", base, "MOCK_ONLY"]
  ];
  return cases.map(([name, input, expected]) => {
    const result = evaluateTrustRequest(input);
    return { name, expected, actual: result.code, pass: result.code === expected, status: result.status };
  });
}

function mountTrustConnectPanel() {
  if (!document.body || document.getElementById("portway-trust-connect")) return;
  const style = document.createElement("style");
  style.textContent = `
    #portway-trust-connect{margin:24px auto;padding:20px;max-width:1100px;border:1px solid #294b68;border-radius:16px;background:#071b30;color:#eaf4ff;font:inherit}
    #portway-trust-connect h2{margin:0 0 8px;font-size:1.35rem}
    #portway-trust-connect p{line-height:1.55}
    #portway-trust-connect button{background:#1677b8;color:white;border:0;border-radius:9px;padding:11px 16px;font-weight:600;cursor:pointer}
    #portway-trust-connect button:focus-visible{outline:3px solid #8bd5ff;outline-offset:3px}
    #portway-trust-connect .tc-note{color:#b8d3e8;font-size:.92rem}
    #portway-trust-connect .tc-results{padding-left:20px;line-height:1.8}
    #portway-trust-connect .tc-pass{color:#86e2ad}#portway-trust-connect .tc-fail{color:#ffb2a9}
  `;
  document.head.append(style);
  const section = document.createElement("section");
  section.id = "portway-trust-connect";
  section.setAttribute("aria-labelledby", "portway-trust-title");
  const title = document.createElement("h2");
  title.id = "portway-trust-title";
  title.textContent = "PORTWAY TRUST CONNECT";
  const intro = document.createElement("p");
  intro.textContent = "Digital Identity × Digital Signature × KYB × AI Agent — Web2 First, Web3 Optional.";
  const note = document.createElement("p");
  note.className = "tc-note";
  note.textContent = "CHẾ ĐỘ STAGING / MOCK ONLY. Không kết nối VNeID, không gửi dữ liệu cá nhân, không xác minh chữ ký thật và không lưu thông tin định danh. Kết quả chỉ kiểm tra logic kiểm soát.";
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Chạy 6 ca kiểm thử mô phỏng";
  const summary = document.createElement("p");
  summary.setAttribute("aria-live", "polite");
  const list = document.createElement("ul");
  list.className = "tc-results";
  button.addEventListener("click", () => {
    const results = runTrustConnectMockSuite();
    list.replaceChildren();
    for (const item of results) {
      const li = document.createElement("li");
      li.className = item.pass ? "tc-pass" : "tc-fail";
      li.textContent = (item.pass ? "PASS — " : "FAIL — ") + item.name + " (" + item.actual + ")";
      list.append(li);
    }
    const passed = results.filter(x => x.pass).length;
    summary.textContent = passed + "/" + results.length + " ca mô phỏng đạt. Không phải kiểm thử tích hợp VNeID thật.";
  });
  section.append(title, intro, note, button, summary, list);
  const anchor = document.querySelector("main") || document.body;
  anchor.append(section);
}
if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountTrustConnectPanel, { once: true });
  else mountTrustConnectPanel();
}
