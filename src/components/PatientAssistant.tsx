import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import helper from "@/assets/assistant-helper.jpg.asset.json";
import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { PromptInput, PromptInputFooter, PromptInputSubmit, PromptInputTextarea } from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { askAssistant } from "@/lib/assistant.functions";
import { ASSISTANT_MAX_CHARS, ASSISTANT_MAX_TURNS, ASSISTANT_SUGGESTIONS, type AssistantMessage } from "@/lib/assistant";

const FAILED = "I could not answer just now. Please try again in a moment.";

/** Floating help chat for patients. One conversation, kept only while the page is open. */
export function PatientAssistant() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [draft, setDraft] = useState("");
  const ask = useServerFn(askAssistant);
  const reply = useMutation({
    mutationFn: (history: AssistantMessage[]) => ask({ data: { messages: history.slice(-ASSISTANT_MAX_TURNS) } }),
    onSuccess: (res) => setMessages((m) => [...m, { role: "assistant", content: res.ok ? res.text : FAILED }]),
    onError: () => setMessages((m) => [...m, { role: "assistant", content: FAILED }]),
  });

  const send = (text: string) => {
    const question = text.trim().slice(0, ASSISTANT_MAX_CHARS);
    if (!question || reply.isPending) return;
    const history: AssistantMessage[] = [...messages, { role: "user", content: question }];
    setMessages(history);
    setDraft("");
    reply.mutate(history);
  };

  if (!open) {
    return (
      <div className="fixed right-4 bottom-4 z-40 flex items-center gap-2">
        <p aria-hidden="true" className="pointer-events-none rounded-full border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground shadow-lg">I am Happy to Help!</p>
        <button type="button" onClick={() => setOpen(true)} aria-label="Open help assistant" title="I am Happy to Help!"
          className="size-16 shrink-0 overflow-hidden rounded-full border-2 border-primary bg-card shadow-lg transition-transform hover:scale-105 focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden motion-reduce:transition-none">
          <img src={helper.url} alt="" width={256} height={256} className="size-full object-cover" />
        </button>
      </div>
    );
  }
  return (
    <section aria-label="Help assistant" className="fixed right-3 bottom-3 z-40 flex h-[min(560px,calc(100dvh-1.5rem))] w-[min(380px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-md border border-border bg-card shadow-xl">
      <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b border-border px-3 py-2">
        <img src={helper.url} alt="" width={256} height={256} className="size-9 shrink-0 rounded-full border border-primary object-cover" />
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-heading">NeuroTriage Assistant</h2>
          <p className="truncate text-[11px] text-muted-foreground">Your reports, CT scans and brain health</p>
        </div>
        <Button type="button" size="icon" variant="ghost" className="shrink-0" aria-label="Close help assistant" onClick={() => setOpen(false)}><X className="size-4" /></Button>
      </header>
      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="gap-4 p-3">
          {messages.length === 0 && (
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">Hello. I can explain your reports, symptoms and warning signs, remedies and recovery, brain health and head CT scans.</p>
              <div className="flex flex-col items-start gap-1.5">
                {ASSISTANT_SUGGESTIONS.map((s) => (
                  <Button key={s} type="button" variant="outline" size="sm" className="h-auto py-1.5 text-left whitespace-normal" onClick={() => send(s)}>{s}</Button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <Message key={i} from={m.role}>
              <MessageContent className="group-[.is-user]:rounded-md group-[.is-user]:bg-primary group-[.is-user]:px-3 group-[.is-user]:py-2 group-[.is-user]:text-primary-foreground">
                {m.role === "assistant" ? <MessageResponse>{m.content}</MessageResponse> : m.content}
              </MessageContent>
            </Message>
          ))}
          {reply.isPending && <div role="status"><Shimmer className="text-sm">Thinking…</Shimmer></div>}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <div className="border-t border-border p-2">
        <PromptInput onSubmit={(message) => send(message.text)}>
          <PromptInputTextarea autoFocus value={draft} maxLength={ASSISTANT_MAX_CHARS} onChange={(e) => setDraft(e.currentTarget.value)}
            placeholder="Ask about your report, symptoms or remedies" aria-label="Your question" className="min-h-12" />
          <PromptInputFooter className="justify-end">
            <PromptInputSubmit status={reply.isPending ? "submitted" : "ready"} disabled={reply.isPending || !draft.trim()} aria-label="Send question" />
          </PromptInputFooter>
        </PromptInput>
        <p className="mt-1.5 text-[10px] leading-snug text-muted-foreground">Not medical advice. In an emergency, call your local emergency number.</p>
      </div>
    </section>
  );
}
