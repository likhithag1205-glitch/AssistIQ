import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Brain,
  Plus,
  Send,
  Sparkles,
  LogOut,
  MessageSquare,
  History,
  User,
  ChevronDown,
  ChevronRight,
  Search,
  Target,
  ShieldAlert,
  Heart,
  FileText,
  Pin,
  PinOff,
  Pencil,
  Trash2,
  Check,
  X,
} from "lucide-react";
import { toast } from "sonner";

type Msg = { id?: string; role: "user" | "assistant"; content: string; recalled_memory_ids?: string[] };
type Conv = { id: string; title: string; updated_at: string };
type Recalled = { id: string; content: string; similarity: number; kind: string };
type Memory = { id: string; content: string; kind: string; created_at: string; pinned?: boolean };

type Section = "chat" | "history" | "about" | "search";

export default function Dashboard() {
  const navigate = useNavigate();
  const [conversations, setConversations] = useState<Conv[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [lastRecalled, setLastRecalled] = useState<Recalled[]>([]);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [section, setSection] = useState<Section>("chat");
  const [historyOpen, setHistoryOpen] = useState(true);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Memory[]>([]);
  const [searching, setSearching] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (!session) navigate("/auth");
    });
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) navigate("/auth");
      else loadAll();
    });
    return () => sub.subscription.unsubscribe();
    // eslint-disable-next-line
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, sending]);

  const loadAll = async () => {
    const { data: userData } = await supabase.auth.getUser();
    setEmail(userData.user?.email ?? "");
    const { data: profile } = await supabase.from("profiles").select("display_name").maybeSingle();
    setDisplayName(profile?.display_name ?? "");
    const { data: convs } = await supabase
      .from("conversations")
      .select("id,title,updated_at")
      .order("updated_at", { ascending: false });
    setConversations(convs ?? []);
    await loadMemories();
    setActiveId(null);
    setMessages([]);
    setLastRecalled([]);
    setSection("chat");
  };

  const runMemorySearch = async (q: string) => {
    const term = q.trim();
    if (!term) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    const { data } = await supabase
      .from("memories")
      .select("id,content,kind,created_at")
      .ilike("content", `%${term}%`)
      .order("created_at", { ascending: false })
      .limit(50);
    setSearchResults((data as any) ?? []);
    setSearching(false);
  };

  const loadMemories = async () => {
    const { data } = await supabase
      .from("memories")
      .select("id,content,kind,created_at,pinned")
      .order("pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100);
    setMemories((data as any) ?? []);
  };

  const deleteMemory = async (id: string) => {
    if (!confirm("Delete this memory? AssistIQ will forget this fact.")) return;
    const prev = memories;
    setMemories((m) => m.filter((x) => x.id !== id));
    setSearchResults((r) => r.filter((x) => x.id !== id));
    const { error } = await supabase.from("memories").delete().eq("id", id);
    if (error) {
      setMemories(prev);
      toast.error("Failed to delete memory");
    } else {
      toast.success("Memory deleted");
    }
  };

  const updateMemory = async (id: string, content: string) => {
    const trimmed = content.trim();
    if (!trimmed) return;
    const { error } = await supabase.from("memories").update({ content: trimmed }).eq("id", id);
    if (error) {
      toast.error("Failed to update memory");
      return;
    }
    setMemories((m) => m.map((x) => (x.id === id ? { ...x, content: trimmed } : x)));
    setSearchResults((r) => r.map((x) => (x.id === id ? { ...x, content: trimmed } : x)));
    toast.success("Memory updated");
  };

  const togglePinMemory = async (id: string, pinned: boolean) => {
    const next = !pinned;
    setMemories((m) =>
      [...m.map((x) => (x.id === id ? { ...x, pinned: next } : x))].sort((a, b) => {
        if (!!b.pinned !== !!a.pinned) return Number(!!b.pinned) - Number(!!a.pinned);
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      })
    );
    setSearchResults((r) => r.map((x) => (x.id === id ? { ...x, pinned: next } : x)));
    const { error } = await supabase.from("memories").update({ pinned: next }).eq("id", id);
    if (error) {
      toast.error("Failed to update pin");
      loadMemories();
    }
  };

  const selectConv = async (id: string) => {
    setActiveId(id);
    setSection("chat");
    setLastRecalled([]);
    const { data } = await supabase
      .from("messages")
      .select("id,role,content,recalled_memory_ids")
      .eq("conversation_id", id)
      .order("created_at", { ascending: true });
    setMessages((data as any) ?? []);
  };

  const newConv = () => {
    setActiveId(null);
    setMessages([]);
    setLastRecalled([]);
    setSection("chat");
  };

  const send = async () => {
    if (!input.trim() || sending) return;
    const text = input.trim();
    setInput("");
    setMessages((m) => [...m, { role: "user", content: text }]);
    setSending(true);
    try {
      const { data, error } = await supabase.functions.invoke("chat", {
        body: { conversationId: activeId, message: text },
      });
      if (error) throw error;
      setMessages((m) => [...m, { role: "assistant", content: data.reply }]);
      setLastRecalled(data.recalled ?? []);
      if (!activeId) setActiveId(data.conversationId);
      // refresh sidebar lists
      const { data: convs } = await supabase
        .from("conversations")
        .select("id,title,updated_at")
        .order("updated_at", { ascending: false });
      setConversations(convs ?? []);
      loadMemories();
    } catch (e: any) {
      toast.error(e.message ?? "Failed to send");
      setMessages((m) => m.slice(0, -1));
      setInput(text);
    } finally {
      setSending(false);
    }
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    navigate("/");
  };

  const NavBtn = ({
    icon: Icon,
    label,
    onClick,
    active,
    right,
  }: {
    icon: any;
    label: string;
    onClick: () => void;
    active?: boolean;
    right?: React.ReactNode;
  }) => (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "hover:bg-sidebar-accent/50 text-sidebar-foreground/90"
      }`}
    >
      <Icon className="h-4 w-4 shrink-0 opacity-80" />
      <span className="flex-1 text-left truncate">{label}</span>
      {right}
    </button>
  );

  const MemoryCard = ({ m }: { m: Memory }) => {
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(m.content);
    return (
      <div
        className={`rounded-xl border p-4 shadow-soft transition-colors ${
          m.pinned ? "bg-accent/5 border-accent/40" : "bg-card"
        }`}
      >
        <div className="flex items-center justify-between text-[11px] mb-2 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="rounded bg-accent/15 text-accent-foreground px-1.5 py-0.5 font-medium">
              {m.kind}
            </span>
            {m.pinned && (
              <span className="flex items-center gap-1 rounded bg-primary/15 text-primary px-1.5 py-0.5 font-medium">
                <Pin className="h-3 w-3" /> Pinned
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-muted-foreground mr-1">
              {new Date(m.created_at).toLocaleDateString()}
            </span>
            <button
              onClick={() => togglePinMemory(m.id, !!m.pinned)}
              className="p-1 rounded hover:bg-accent/20 transition-colors"
              title={m.pinned ? "Unpin" : "Pin"}
              aria-label={m.pinned ? "Unpin memory" : "Pin memory"}
            >
              {m.pinned ? (
                <PinOff className="h-3.5 w-3.5 text-muted-foreground" />
              ) : (
                <Pin className="h-3.5 w-3.5 text-muted-foreground" />
              )}
            </button>
            {!editing && (
              <button
                onClick={() => {
                  setDraft(m.content);
                  setEditing(true);
                }}
                className="p-1 rounded hover:bg-accent/20 transition-colors"
                title="Edit"
                aria-label="Edit memory"
              >
                <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
              </button>
            )}
            <button
              onClick={() => deleteMemory(m.id)}
              className="p-1 rounded hover:bg-destructive/20 transition-colors"
              title="Delete"
              aria-label="Delete memory"
            >
              <Trash2 className="h-3.5 w-3.5 text-destructive" />
            </button>
          </div>
        </div>
        {editing ? (
          <div className="space-y-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={3}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                <X className="h-3.5 w-3.5 mr-1" /> Cancel
              </Button>
              <Button
                size="sm"
                onClick={async () => {
                  await updateMemory(m.id, draft);
                  setEditing(false);
                }}
                disabled={!draft.trim() || draft.trim() === m.content}
              >
                <Check className="h-3.5 w-3.5 mr-1" /> Save
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-sm leading-relaxed">{m.content}</p>
        )}
      </div>
    );
  };

  const initials = (displayName || email || "U")
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");

  const profileInsights = useMemo(() => {
    const preferences = memories.filter((m) => /pref|like|prefer|favor/i.test(m.kind + " " + m.content));
    const objections = memories.filter((m) => /object|complain|issue|concern|problem|dislike/i.test(m.kind + " " + m.content));
    const intent = memories.filter((m) => /buy|purchase|interest|want|need|consider|budget|pric/i.test(m.kind + " " + m.content));
    const summary = memories.length === 0
      ? "Not enough conversations yet to build a profile. Start chatting and AssistIQ will learn about you."
      : `Based on ${memories.length} remembered fact${memories.length === 1 ? "" : "s"}, ${displayName || "this user"} has ${preferences.length} known preference${preferences.length === 1 ? "" : "s"}, ${objections.length} past objection${objections.length === 1 ? "" : "s"}, and ${intent.length} signal${intent.length === 1 ? "" : "s"} of purchase intent.`;
    return { preferences, objections, intent, summary };
  }, [memories, displayName]);

  return (
    <div className="flex h-screen bg-background">
      {/* Sidebar */}
      <aside className="flex w-56 md:w-72 flex-col border-r bg-sidebar text-sidebar-foreground shrink-0">
        <div className="flex items-center gap-2 p-5 border-b border-sidebar-border">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-hero">
            <Brain className="h-5 w-5 text-primary-foreground" />
          </div>
          <span className="font-display text-lg font-bold text-white">AssistIQ</span>
        </div>

        <div className="p-3 space-y-1">
          <NavBtn
            icon={Plus}
            label="New chat"
            onClick={newConv}
            active={section === "chat" && !activeId}
          />

          <div>
            <NavBtn
              icon={History}
              label="History"
              onClick={() => setHistoryOpen((v) => !v)}
              right={
                historyOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 opacity-60" />
                )
              }
            />
            {historyOpen && (
              <div className="mt-1 ml-2 max-h-72 overflow-y-auto space-y-0.5 pr-1">
                {conversations.length === 0 && (
                  <p className="px-3 py-3 text-xs text-sidebar-foreground/60">
                    No past chats yet
                  </p>
                )}
                {conversations.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => selectConv(c.id)}
                    className={`flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-xs transition-colors ${
                      activeId === c.id
                        ? "bg-sidebar-accent text-sidebar-accent-foreground"
                        : "hover:bg-sidebar-accent/40 text-sidebar-foreground/80"
                    }`}
                    title={c.title}
                  >
                    <MessageSquare className="h-3 w-3 shrink-0 opacity-60" />
                    <span className="truncate">{c.title}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <NavBtn
            icon={Search}
            label="Memory Search"
            onClick={() => setSection("search")}
            active={section === "search"}
          />

          <NavBtn
            icon={User}
            label="What AI knows about me"
            onClick={() => setSection("about")}
            active={section === "about"}
            right={
              <span className="rounded bg-accent/20 text-accent-foreground text-[10px] px-1.5 py-0.5 font-medium">
                {memories.length}
              </span>
            }
          />
        </div>

        <div className="flex-1" />

        <div className="border-t border-sidebar-border p-3">
          <div className="mb-2 rounded-lg bg-sidebar-accent/40 p-3">
            <div className="flex items-center gap-2 text-xs text-sidebar-foreground/70">
              <Sparkles className="h-3.5 w-3.5 text-accent" /> Memory bank
            </div>
            <div className="mt-1 font-display text-2xl font-bold text-white">
              {memories.length}
            </div>
            <div className="text-[11px] text-sidebar-foreground/60">
              facts remembered about you
            </div>
          </div>
          <button
            onClick={signOut}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-sidebar-accent/50"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 flex flex-col min-w-0">
        <header className="flex items-center justify-between border-b px-6 py-4">
          <div className="min-w-0">
            <h1 className="font-display text-lg font-semibold truncate">
              {section === "about"
                ? "What AssistIQ knows about you"
                : section === "search"
                ? "Memory Search"
                : activeId
                ? conversations.find((c) => c.id === activeId)?.title ?? "Conversation"
                : "New chat"}
            </h1>
            <p className="text-xs text-muted-foreground">
              Hi {displayName || "there"} — I remember everything we've discussed.
            </p>
          </div>

          <button
            onClick={() => setProfileOpen(true)}
            className="flex items-center gap-2 rounded-full border bg-card px-2 py-1.5 hover:bg-accent/10 transition-colors"
            aria-label="Open profile"
          >
            <Avatar className="h-8 w-8">
              <AvatarFallback className="bg-hero text-primary-foreground text-xs font-semibold">
                {initials || "U"}
              </AvatarFallback>
            </Avatar>
            <div className="hidden md:block pr-2 text-left leading-tight">
              <div className="text-xs font-semibold truncate max-w-[140px]">
                {displayName || "User"}
              </div>
              <div className="text-[10px] text-muted-foreground truncate max-w-[140px]">
                {email}
              </div>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground hidden md:block" />
          </button>

          <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
            <DialogContent className="max-w-lg w-full p-0 overflow-hidden">
              <div className="p-8 bg-hero text-primary-foreground">
                <DialogHeader>
                  <DialogTitle className="sr-only">Your Profile</DialogTitle>
                </DialogHeader>
                <div className="flex items-center gap-5">
                  <Avatar className="h-20 w-20 ring-4 ring-white/30 shrink-0">
                    <AvatarFallback className="bg-white/20 text-white text-2xl font-bold">
                      {initials || "U"}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="font-display text-2xl font-bold truncate">
                      {displayName || "User"}
                    </div>
                    <div className="text-sm opacity-80 truncate mt-1">{email}</div>
                  </div>
                </div>
              </div>

              <div className="p-8 space-y-6 max-h-[60vh] overflow-y-auto">
                <div>
                  <div className="flex items-center gap-2 mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <FileText className="h-3.5 w-3.5" /> AI-generated profile summary
                  </div>
                  <p className="text-sm leading-relaxed text-foreground/90">
                    {profileInsights.summary}
                  </p>
                </div>

                <div>
                  <div className="flex items-center gap-2 mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <Heart className="h-3.5 w-3.5 text-accent" /> Preferences
                    <span className="ml-auto text-[10px] font-normal">{profileInsights.preferences.length}</span>
                  </div>
                  {profileInsights.preferences.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No preferences captured yet.</p>
                  ) : (
                    <ul className="space-y-2">
                      {profileInsights.preferences.slice(0, 5).map((m) => (
                        <li key={m.id} className="text-sm leading-relaxed border-l-2 border-accent/40 pl-3">
                          {m.content}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <div className="flex items-center gap-2 mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <ShieldAlert className="h-3.5 w-3.5 text-destructive" /> Past objections
                    <span className="ml-auto text-[10px] font-normal">{profileInsights.objections.length}</span>
                  </div>
                  {profileInsights.objections.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No objections recorded.</p>
                  ) : (
                    <ul className="space-y-2">
                      {profileInsights.objections.slice(0, 5).map((m) => (
                        <li key={m.id} className="text-sm leading-relaxed border-l-2 border-destructive/40 pl-3">
                          {m.content}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <div className="flex items-center gap-2 mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <Target className="h-3.5 w-3.5 text-primary" /> Purchase intent
                    <span className="ml-auto text-[10px] font-normal">{profileInsights.intent.length}</span>
                  </div>
                  {profileInsights.intent.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No purchase intent signals yet.</p>
                  ) : (
                    <ul className="space-y-2">
                      {profileInsights.intent.slice(0, 5).map((m) => (
                        <li key={m.id} className="text-sm leading-relaxed border-l-2 border-primary/40 pl-3">
                          {m.content}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <button
                  onClick={signOut}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-sm hover:bg-accent/10 transition-colors"
                >
                  <LogOut className="h-4 w-4" /> Sign out
                </button>
              </div>
            </DialogContent>
          </Dialog>
        </header>

        {section === "search" ? (
          <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
            <div className="mx-auto max-w-3xl">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runMemorySearch(searchQuery);
                }}
                className="flex gap-2"
              >
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder='Try: "show objections about pricing"'
                    className="pl-9"
                  />
                </div>
                <Button type="submit" disabled={searching || !searchQuery.trim()}>
                  Search
                </Button>
              </form>

              <div className="mt-3 flex flex-wrap gap-2">
                {[
                  "show objections about pricing",
                  "preferences about design",
                  "purchase intent",
                ].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setSearchQuery(s);
                      runMemorySearch(s);
                    }}
                    className="text-[11px] rounded-full border bg-card px-2.5 py-1 hover:bg-accent/10 transition-colors text-muted-foreground"
                  >
                    {s}
                  </button>
                ))}
              </div>

              <div className="mt-6 space-y-3">
                {searching && (
                  <p className="text-sm text-muted-foreground">Searching memories…</p>
                )}
                {!searching && searchQuery && searchResults.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    No memories matched "{searchQuery}".
                  </p>
                )}
                {!searching && !searchQuery && (
                  <p className="text-sm text-muted-foreground">
                    Type a query above to search across everything AssistIQ remembers about you.
                  </p>
                )}
                {searchResults.map((m) => (
                  <MemoryCard key={m.id} m={m} />
                ))}
              </div>
            </div>
          </div>
        ) : section === "about" ? (
          <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
            <div className="mx-auto max-w-3xl space-y-3">
              {memories.length === 0 && (
                <div className="text-center py-16">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-hero shadow-glow">
                    <User className="h-7 w-7 text-primary-foreground" />
                  </div>
                  <h2 className="mt-5 font-display text-xl font-semibold">
                    Nothing learned yet
                  </h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Start chatting and I'll begin remembering details about you here.
                  </p>
                </div>
              )}
              {memories.map((m) => (
                <MemoryCard key={m.id} m={m} />
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="flex-1 flex min-h-0">
              <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 md:px-8 py-6 space-y-4">
                {messages.length === 0 && !sending && (
                  <div className="mx-auto max-w-md text-center py-16">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-hero shadow-glow">
                      <Brain className="h-7 w-7 text-primary-foreground" />
                    </div>
                    <h2 className="mt-5 font-display text-xl font-semibold">
                      Ask me anything
                    </h2>
                    <p className="mt-2 text-sm text-muted-foreground">
                      Try: "My checkout fails on Safari" — then start a new chat
                      and ask a follow-up. Watch me remember.
                    </p>
                  </div>
                )}
                {messages.map((m, i) => (
                  <div
                    key={i}
                    className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap ${
                        m.role === "user"
                          ? "bg-primary text-primary-foreground"
                          : "bg-card border shadow-soft"
                      }`}
                    >
                      {m.content}
                    </div>
                  </div>
                ))}
                {sending && (
                  <div className="flex justify-start">
                    <div className="rounded-2xl bg-card border px-4 py-3 text-sm shadow-soft">
                      <span className="inline-flex gap-1">
                        <span className="h-2 w-2 rounded-full bg-primary animate-pulse" />
                        <span className="h-2 w-2 rounded-full bg-primary animate-pulse [animation-delay:120ms]" />
                        <span className="h-2 w-2 rounded-full bg-primary animate-pulse [animation-delay:240ms]" />
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Memory recall panel */}
              <aside className="hidden lg:flex w-80 flex-col border-l bg-card-grad">
                <div className="border-b p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Sparkles className="h-4 w-4 text-accent" />
                    Memory used in last reply
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Matched facts from your past conversations.
                  </p>
                </div>
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {lastRecalled.length === 0 && (
                    <p className="text-xs text-muted-foreground">
                      No memory recalled yet. Send a message to see what the AI remembers.
                    </p>
                  )}
                  {lastRecalled.map((r) => (
                    <div key={r.id} className="rounded-lg border bg-background p-3">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="rounded bg-accent/15 text-accent-foreground px-1.5 py-0.5 font-medium">
                          {r.kind}
                        </span>
                        <span className="text-muted-foreground">
                          sim {(r.similarity * 100).toFixed(0)}%
                        </span>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed">{r.content}</p>
                    </div>
                  ))}
                </div>
              </aside>
            </div>

            {/* Composer */}
            <div className="border-t p-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send();
                }}
                className="mx-auto flex max-w-3xl gap-2"
              >
                <Input
                  placeholder="Describe your issue…"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={sending}
                  maxLength={4000}
                />
                <Button type="submit" disabled={sending || !input.trim()}>
                  <Send className="h-4 w-4" />
                </Button>
              </form>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
