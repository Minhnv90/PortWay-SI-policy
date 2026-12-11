"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, History, LayoutGrid, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SpeechControls } from "@/components/si-speech-controls";
import { CollaborationTools } from "@/components/si-collaboration-tools";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { appendVoiceDraft, PORTWAY_DRAFT_LIMIT } from "@/lib/portway/voice-draft";
import { requestChat, type ChatFailureResult } from "@/lib/portway/chat-request";
import { ChatFailure } from "./chat-failure";
import { parseAnswer } from "@/lib/portway/normalize";
import { LANGUAGES, STRINGS } from "@/lib/portway/i18n";
import { makeId, type Answer, type ChatMessage, type LangCode } from "@/lib/portway/types";
import { AnswerCard } from "./answer-card";
import { B2BWorkflow } from "./b2b-workflow";
import { BusinessReferences } from "./business-references";
import { HistorySheet } from "./history-sheet";
import { IdentityOnboarding } from "./identity-onboarding";
import { HomeScreen } from "./home-screen";
import { ModulesList } from "./modules-list";
import { PortAvatar } from "./port-avatar";
import { PortOperationsHandbook } from "./port-operations-handbook";
import { ShipmentEvidencePanel } from "./shipment-evidence-panel";
import { TradeEvidenceWorkflow } from "./trade-evidence-workflow";
import { PqcReadinessPanel } from "./pqc-readiness-panel";
import { NewsBriefsPanel } from "./news-briefs-panel";
import { RfqWorkspacePanel } from "./rfq-workspace-panel";
import { WorkspaceCrmPanel } from "./workspace-crm-panel";
import { EmployeeLearningLab } from "./employee-learning-lab";
import { DigitalEconomyHandbook } from "./digital-economy-handbook";
import { PortDispatchDemo } from "./port-dispatch-demo";
import { GanhRaiMap } from "./ganh-rai-map";
import { usePortwayStore } from "./use-portway-store";

type WorkspaceOption = { id: string; name: string; role: string };
type ZoneOption = { zone_key: string; display_name: string };
function isWorkspaceOption(value: unknown): value is WorkspaceOption {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string" && typeof row.name === "string" && typeof row.role === "string";
}
function isZoneOption(value: unknown): value is ZoneOption {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.zone_key === "string" && typeof row.display_name === "string";
}

type ChatPayload = {
  mode?: "research";
  uiLanguage: LangCode;
  messages: { role: ChatMessage["role"]; content: string }[];
  workspace_id?: string;
  zone_key?: string;
  memoryConsent?: boolean;
};

const RESEARCH_COPY: Record<LangCode, { label: string; notice: string; useSample: string; example: string }> = {
  vi: {
    label: "Nghiên cứu (thử nghiệm)",
    notice: "Bản thử dùng câu mẫu; nếu bật kết nối thật, chỉ câu này được gửi đến dịch vụ nghiên cứu, không kèm lịch sử hay tệp. Không nhập dữ liệu cá nhân hoặc bí mật.",
    useSample: "Điền câu mẫu",
    example: "So sánh báo giá: A trọn gói 1.130 USD, B cước 1.020 USD chưa có phụ phí. B rẻ hơn khi nào?",
  },
  en: { label: "Research (trial)", notice: "The demo uses sample questions. If live access is enabled, only this question is sent to the research service, without history or files. Do not enter personal or secret information.", useSample: "Fill sample", example: "Compare quotes: A is USD 1,130 all in; B lists USD 1,020 before unquoted surcharges. When is B cheaper?" },
  zh: { label: "研究（试用）", notice: "试用版使用示例问题。若启用实时连接，只发送本条问题，不附带历史或文件。不要输入个人或机密信息。", useSample: "填写示例", example: "比较报价：A 总价为 1130 美元，B 基础运费为 1020 美元，未报价附加费。B 何时更便宜？" },
  ja: { label: "調査（試用）", notice: "試用版では質問例を使います。実接続を有効にした場合も、この質問だけが送信され、履歴やファイルは含まれません。個人情報や機密情報は入力しないでください。", useSample: "質問例を入力", example: "見積もりを比較してください。A は総額 1,130 米ドル、B は追加料金未提示で基本運賃 1,020 米ドルです。B が安いのはどんな場合ですか？" },
  ko: { label: "조사(시험판)", notice: "시험판은 예시 질문을 사용합니다. 실제 연결을 켜면 이 질문만 전송되고 기록이나 파일은 포함되지 않습니다. 개인정보나 기밀을 입력하지 마세요.", useSample: "예시 입력", example: "견적 비교: A는 총 1,130달러이고, B는 추가 요금 미포함 기본 운임이 1,020달러입니다. 언제 B가 더 저렴한가요?" },
  ar: { label: "البحث (تجريبي)", notice: "تستخدم النسخة التجريبية أسئلة نموذجية. إذا فُعّل الاتصال المباشر، يُرسل هذا السؤال وحده دون المحفوظات أو الملفات. لا تُدخل معلومات شخصية أو سرية.", useSample: "أدخل المثال", example: "قارن عرضين: (أ) 1130 دولارًا إجمالًا؛ (ب) 1020 دولارًا قبل الرسوم الإضافية غير المذكورة. متى يكون (ب) أقل كلفة؟" },
};

function parseStoredAnswer(json: string | undefined): Answer | null {
  if (!json) return null;
  const answer = parseAnswer(json);
  if (!answer) return null;
  // Only persisted API envelopes may carry this provenance; ordinary model
  // output still goes through parseAnswer, which never trusts the field.
  try {
    const mode = JSON.parse(json)?.researchMode;
    if (mode === "simulation" || mode === "worker") answer.researchMode = mode;
  } catch { /* keep normalized standard answer */ }
  return answer;
}

export function ChatApp() {
  const store = usePortwayStore();
  const { lang, active, conversations } = store;
  const t = STRINGS[lang];
  const researchCopy = RESEARCH_COPY[lang];
  const toolsLabel = { vi: "Công cụ khác", en: "More tools", zh: "更多工具", ja: "その他のツール", ko: "추가 도구", ar: "أدوات أخرى" }[lang];

  const [input, setInput] = useState("");
  const [researchMode, setResearchMode] = useState(false);
  const [memoryConsent, setMemoryConsent] = useState(false);
  const [memoryStatus, setMemoryStatus] = useState("");
  const [workspaceOptions, setWorkspaceOptions] = useState<WorkspaceOption[]>([]);
  const [zoneOptions, setZoneOptions] = useState<ZoneOption[]>([]);
  const [workspaceId, setWorkspaceId] = useState("");
  const [zoneKey, setZoneKey] = useState("");
  const [workspaceStatus, setWorkspaceStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ChatFailureResult | null>(null);
  const failureScope = useRef(0);
  const inFlight = useRef<{ id: string | null; deleted: boolean } | null>(null);
  const failedRequest = useRef<{ conversationId: string | null; payload: ChatPayload } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [modulesOpen, setModulesOpen] = useState(false);
  const speechContext = useRef(0);
  const [speechRevision, setSpeechRevision] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const selectedScope = workspaceId && zoneKey ? { workspaceId, zoneKey } : null;
  const activeMatchesScope = Boolean(active && (
    selectedScope
      ? active.workspaceId === selectedScope.workspaceId && active.zoneKey === selectedScope.zoneKey
      : !workspaceId && !zoneKey && !active.workspaceId && !active.zoneKey
  ));
  const messages = useMemo(() => activeMatchesScope ? active?.messages ?? [] : [], [active, activeMatchesScope]);
  const scopedConversations = conversations.filter((conversation) => selectedScope
    ? conversation.workspaceId === selectedScope.workspaceId && conversation.zoneKey === selectedScope.zoneKey
    : !workspaceId && !zoneKey && !conversation.workspaceId && !conversation.zoneKey);

  useEffect(() => {
    setMemoryConsent(false);
    store.setActiveId(null);
    failedRequest.current = null;
    setFailure(null);
    failureScope.current++;
  }, [workspaceId, zoneKey, store.setActiveId]);

  useEffect(() => {
    let active = true;
    fetch("/api/workspaces", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Cần đăng nhập Cloudflare Access.");
        const rows: WorkspaceOption[] = Array.isArray(data.workspaces) ? data.workspaces.filter(isWorkspaceOption) : [];
        if (!active) return;
        setWorkspaceOptions(rows);
        setWorkspaceId((current) => rows.some((row) => row.id === current) ? current : rows[0]?.id || "");
        setWorkspaceStatus(rows.length ? "" : "Tài khoản chưa có Workspace được cấp quyền.");
      })
      .catch((error) => { if (active) setWorkspaceStatus(error instanceof Error ? error.message : "Không tải được Workspace."); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setZoneOptions([]);
    setZoneKey("");
    if (!workspaceId) return () => { active = false; };
    fetch("/api/workspace/zones?workspace_id=" + encodeURIComponent(workspaceId), { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Không tải được Zone.");
        const rows: ZoneOption[] = Array.isArray(data.zones) ? data.zones.filter(isZoneOption) : [];
        if (!active) return;
        setZoneOptions(rows);
        setZoneKey(rows.find((row) => row.zone_key === "default")?.zone_key || rows[0]?.zone_key || "");
        setWorkspaceStatus(rows.length ? "" : "Workspace chưa có Zone đang hoạt động.");
      })
      .catch((error) => { if (active) setWorkspaceStatus(error instanceof Error ? error.message : "Không tải được Zone."); });
    return () => { active = false; };
  }, [workspaceId]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, busy, failure]);

  function clearFailure() {
    failureScope.current++;
    failedRequest.current = null;
    setFailure(null);
  }

  async function ask(conversationId: string | null, payload: ChatPayload) {
    setBusy(true);
    clearFailure();
    const scope = failureScope.current;
    const pending = { id: conversationId, deleted: false };
    inFlight.current = pending;
    try {
      const result = await requestChat(payload);
      if (pending.deleted) return;
      if ("failure" in result) {
        if (scope !== failureScope.current) return;
        failedRequest.current = { conversationId, payload };
        setFailure(result);
        return;
      }
      const data = result;
      store.addMessage(conversationId, {
        id: makeId(),
        role: "assistant",
        text: data.answer.summary || data.answer.declineMessage,
        answerJson: JSON.stringify(data.answer),
        createdAt: Date.now(),
        ...(payload.mode === "research" ? { researchTurn: true } : {}),
      });
    } finally {
      if (inFlight.current === pending) inFlight.current = null;
      setBusy(false);
    }
  }

  function invalidateSpeech() {
    speechContext.current++;
    setSpeechRevision(speechContext.current);
  }

  async function enableMemory() {
    if (!workspaceId || !zoneKey) { setMemoryStatus("Chọn Workspace và Zone trước khi bật Memory."); return; }
    try {
      const response = await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          action: "save", consent: true, workspace_id: workspaceId, zone_key: zoneKey,
          preferences: { language: lang === "vi" ? "vi" : "en", format: "brief", units: "metric" },
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Không thể bật Memory.");
      setMemoryConsent(true);
      setMemoryStatus("Đã bật Memory: chỉ lưu ngôn ngữ, định dạng trả lời và đơn vị đo trong Workspace/Zone này; tự hết hạn sau 30 ngày.");
    } catch (error) {
      setMemoryConsent(false);
      setMemoryStatus(error instanceof Error ? error.message : "Không thể bật Memory.");
    }
  }

  async function deleteMemory() {
    if (!workspaceId || !zoneKey) { setMemoryStatus("Chọn Workspace và Zone để xóa Memory."); return; }
    try {
      const response = await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ action: "delete", workspace_id: workspaceId, zone_key: zoneKey }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Không thể xóa Memory.");
      setMemoryConsent(false);
      setMemoryStatus("Đã xóa Memory của Workspace/Zone đang chọn.");
    } catch (error) {
      setMemoryStatus(error instanceof Error ? error.message : "Không thể xóa Memory.");
    }
  }

  function send(raw: string) {
    const text = raw.trim();
    if (!text || busy) return;
    invalidateSpeech();
    setInput("");
    setModulesOpen(false);
    const userMessage: ChatMessage = { id: makeId(), role: "user", text, createdAt: Date.now(), ...(researchMode ? { researchTurn: true } : {}) };
    // Never forward chat history from another Workspace/Zone (or an unscoped legacy chat).
    const history = [...(activeMatchesScope ? messages : []), userMessage];
    const conversationId = store.addMessage(activeMatchesScope ? active?.id ?? null : null, userMessage, selectedScope);
    const payload: ChatPayload = researchMode
      ? { mode: "research", uiLanguage: lang, messages: [{ role: "user", content: text.slice(0, 3000) }] }
      : { uiLanguage: lang, workspace_id: workspaceId || undefined, zone_key: zoneKey || undefined, memoryConsent, messages: history.filter((m) => !m.researchTurn).slice(-8).map((m) => ({ role: m.role, content: m.text.slice(0, 3000) })) };
    void ask(conversationId, payload);
  }

  function draftShowcase(prompt: string) {
    setInput((draft) => draft.trim() ? draft : prompt);
    inputRef.current?.focus();
  }

  function retry() {
    const attempt = failedRequest.current;
    if (!failure || busy || !attempt || attempt.conversationId !== (active?.id ?? null)) return;
    invalidateSpeech();
    void ask(attempt.conversationId, attempt.payload);
  }

  function startNewChat() {
    if (busy) return;
    invalidateSpeech();
    store.setActiveId(null);
    setResearchMode(false);
    clearFailure();
    setInput("");
  }

  const lastMessage = messages.at(-1);
  const latestAssistant = !busy && lastMessage?.role === "assistant" ? lastMessage : null;
  const latestAnswer = parseStoredAnswer(latestAssistant?.answerJson);
  const speechText = latestAnswer?.summary || latestAnswer?.declineMessage || latestAssistant?.text;
  const followUps = latestAnswer?.followUps ?? [];

  return (
    <div className="flex h-dvh flex-col bg-background">
      <header className="shrink-0 bg-primary text-primary-foreground">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-1.5 px-3 py-2.5">
          <Button
            variant="ghost"
            size="icon"
            className="text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground"
            onClick={() => setHistoryOpen(true)}
            aria-label={t.history}
          >
            <History className="size-5" aria-hidden="true" />
          </Button>
          <div className="flex min-w-0 flex-1 items-center gap-2 px-1">
            <PortAvatar />
            <div className="flex min-w-0 flex-col leading-tight">
              <div className="flex min-w-0 items-center gap-1.5">
                <h1 className="truncate text-base font-semibold">PortWay AI <span className="text-[10px] font-normal text-primary-foreground/80">v16</span></h1>
              </div>
              <p className="hidden truncate text-xs text-primary-foreground/70 sm:block">{t.tagline}</p>
            </div>
          </div>
          <Select value={lang} onValueChange={(value) => store.setLang(value as LangCode)}>
            <SelectTrigger
              aria-label={t.language}
              className="h-9 w-auto gap-1.5 border-primary-foreground/25 bg-transparent text-primary-foreground [&_svg]:text-primary-foreground/70"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LANGUAGES.map((l) => (
                <SelectItem key={l.code} value={l.code}>
                  {l.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="ghost"
            size="icon"
            className="text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground"
            onClick={() => setModulesOpen(true)}
            aria-label={t.modules}
          >
            <LayoutGrid className="size-5" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground"
            onClick={startNewChat}
            disabled={busy}
            aria-label={t.newChat}
          >
            <Plus className="size-5" aria-hidden="true" />
          </Button>
        </div>
      </header>

      {store.saveError && (
        <p role="status" className="shrink-0 bg-plan-soft px-4 py-1.5 text-center text-xs text-plan">
          {t.saveFailed}
        </p>
      )}

      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 py-4 sm:gap-5 sm:py-5">
          {!store.loaded ? (
            <div className="flex justify-center py-16">
              <Spinner className="size-6 text-muted-foreground" />
            </div>
          ) : messages.length === 0 ? (
            <HomeScreen lang={lang} t={t} onPick={send} onDraft={draftShowcase} disabled={busy} />
          ) : (
            messages.map((message) => {
              if (message.role === "user") {
                return (
                  <div key={message.id} className="flex justify-end">
                    <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-ee-sm bg-primary px-4 py-2.5 text-sm leading-relaxed text-primary-foreground">
                      {message.text}
                    </p>
                  </div>
                );
              }
              const answer = parseStoredAnswer(message.answerJson);
              return answer ? (
                <AnswerCard key={message.id} answer={answer} lang={lang} t={t} />
              ) : (
                <p key={message.id} className="rounded-lg border bg-card p-3.5 text-sm leading-relaxed">
                  {message.text}
                </p>
              );
            })
          )}

          {busy && (
            <div role="status" className="flex items-center gap-2.5 text-sm text-muted-foreground">
              <Spinner className="size-4" />
              {t.searching}
            </div>
          )}

          {failure && !busy && (
            <div role="alert" className="flex flex-col items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3.5 text-sm">
              <ChatFailure failure={failure.failure} requestId={failure.requestId} lang={lang} />
              <Button size="sm" variant="outline" onClick={retry}>
                {t.retry}
              </Button>
            </div>
          )}

          {followUps.length > 0 && (
            <section aria-label={t.followUps} className="flex flex-col gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t.followUps}</h2>
              <ul className="flex flex-wrap gap-2">
                {followUps.map((question) => (
                  <li key={question}>
                    <button
                      type="button"
                      onClick={() => send(question)}
                      className="rounded-full border bg-card px-3.5 py-2 text-start text-sm leading-snug transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      {question}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {store.loaded && (
            <details className="rounded-lg border bg-card px-3">
              <summary className="cursor-pointer py-3 text-sm font-medium">{toolsLabel}</summary>
              <div className="space-y-2 pb-3">
                <IdentityOnboarding />
                <B2BWorkflow />
                <RfqWorkspacePanel />
                <WorkspaceCrmPanel />
                <BusinessReferences />
                <PortOperationsHandbook lang={lang} />
                <ShipmentEvidencePanel lang={lang} />
                <TradeEvidenceWorkflow />
                <PqcReadinessPanel />
                <NewsBriefsPanel lang={lang} />
                {lang === "vi" && <EmployeeLearningLab />}
                <DigitalEconomyHandbook lang={lang} />
                <PortDispatchDemo />
                <GanhRaiMap />
                <CollaborationTools />
              </div>
            </details>
          )}
          <div ref={bottomRef} />
        </div>
      </main>

      <footer className="shrink-0 border-t bg-card pb-[env(safe-area-inset-bottom)]">
        <form
          className="mx-auto flex w-full max-w-3xl items-end gap-2 px-3 py-3"
          onSubmit={(event) => {
            event.preventDefault();
            send(input);
          }}
        >
          <label htmlFor="portway-input" className="sr-only">
            {t.placeholder}
          </label>
          <Textarea
            id="portway-input"
            ref={inputRef}
            value={input}
            rows={1}
            maxLength={PORTWAY_DRAFT_LIMIT}
            placeholder={t.placeholder}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing &&
                event.keyCode !== 229
              ) {
                event.preventDefault();
                send(input);
              }
            }}
            className="max-h-32 min-h-11 resize-none bg-background"
          />
          <Button type="submit" size="icon" className="size-11 shrink-0" disabled={busy || !input.trim()} aria-label={t.send}>
            <ArrowUp className="size-5 rtl:rotate-0" aria-hidden="true" />
          </Button>
        </form>
        <div className="mx-auto w-full max-w-3xl px-3 pt-2">
          <div className="flex flex-wrap gap-2" aria-label="Phạm vi Workspace và Zone">
            <Select value={workspaceId} onValueChange={setWorkspaceId} disabled={!workspaceOptions.length || busy}>
              <SelectTrigger aria-label="Workspace của cuộc trò chuyện" className="h-9 max-w-[48%] flex-1 text-xs"><SelectValue placeholder="Workspace" /></SelectTrigger>
              <SelectContent>{workspaceOptions.map((workspace)=><SelectItem key={workspace.id} value={workspace.id}>{workspace.name} · {workspace.role}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={zoneKey} onValueChange={setZoneKey} disabled={!zoneOptions.length || busy}>
              <SelectTrigger aria-label="Zone của cuộc trò chuyện" className="h-9 max-w-[48%] flex-1 text-xs"><SelectValue placeholder="Zone" /></SelectTrigger>
              <SelectContent>{zoneOptions.map((zone)=><SelectItem key={zone.zone_key} value={zone.zone_key}>{zone.display_name || zone.zone_key}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {workspaceStatus && <p role="status" className="pt-1 text-xs text-muted-foreground">{workspaceStatus}</p>}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={memoryConsent}
                disabled={busy || !workspaceId || !zoneKey}
                onChange={(event) => { if (event.target.checked) void enableMemory(); else setMemoryConsent(false); }}
                className="size-4 accent-primary"
              />
              Cho phép Memory ghi nhớ tùy chọn
            </label>
            <button type="button" onClick={() => void deleteMemory()} disabled={busy || !workspaceId || !zoneKey} className="min-h-9 text-xs font-medium text-destructive underline disabled:opacity-50">
              Xóa Memory
            </button>
          </div>
          <p role="status" aria-live="polite" className="pb-1 text-xs text-muted-foreground">
            {memoryStatus || "Mặc định tắt. Chỉ lưu ngôn ngữ, định dạng và đơn vị đo; không lưu khách hàng, báo giá hay RFQ."}
          </p>
        </div>
        <div className="mx-auto w-full max-w-3xl px-3 pb-1">
          <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-xs font-medium">
            <input
              id="portway-research-mode"
              type="checkbox"
              checked={researchMode}
              disabled={busy || !store.loaded}
              aria-describedby={researchMode ? "portway-research-notice" : undefined}
              onChange={(event) => { clearFailure(); setResearchMode(event.target.checked); }}
              className="size-4 accent-primary"
            />
            {researchCopy.label}
          </label>
          {researchMode && (
            <div className="pb-1">
              <p id="portway-research-notice" role="status" className="text-xs text-muted-foreground">{researchCopy.notice}</p>
              <button type="button" onClick={() => draftShowcase(researchCopy.example)} disabled={busy || !!input.trim()} className="min-h-9 text-xs font-medium text-primary underline disabled:opacity-50">
                {researchCopy.useSample}
              </button>
            </div>
          )}
        </div>
        <div className="mx-auto w-full max-w-3xl px-3 pb-2">
          <SpeechControls
            key={speechRevision}
            allowMic={store.loaded && !busy}
            language="vi-VN"
            readingLanguage={{ vi: "vi-VN", en: "en-US", zh: "zh-CN", ja: "ja-JP", ko: "ko-KR", ar: "ar" }[lang]}
            speechText={speechText}
            onTranscript={(transcript) => {
              if (busy || speechRevision !== speechContext.current) return;
              setInput((draft) => appendVoiceDraft(draft, transcript));
            }}
          />
        </div>
        <p className="px-4 pb-2 text-center text-xs text-muted-foreground">{t.independence}</p>
      </footer>

      <HistorySheet
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        conversations={scopedConversations}
        activeId={store.activeId}
        t={t}
        onSelect={(id) => {
          invalidateSpeech();
          setResearchMode(false);
          store.setActiveId(id);
          clearFailure();
          setHistoryOpen(false);
        }}
        onDelete={(id) => {
          if (inFlight.current?.id === id) inFlight.current.deleted = true;
          if (id === store.activeId) {
            setResearchMode(false);
            invalidateSpeech();
            clearFailure();
          }
          store.removeConversation(id);
        }}
      />

      <Sheet open={modulesOpen} onOpenChange={setModulesOpen}>
        <SheetContent side="right" className="w-96 max-w-[92vw] gap-0 overflow-y-auto p-0">
          <SheetHeader className="border-b">
            <SheetTitle>{t.browseModules}</SheetTitle>
          </SheetHeader>
          <div className="p-3">
            <ModulesList lang={lang} t={t} onPick={send} disabled={busy} />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
