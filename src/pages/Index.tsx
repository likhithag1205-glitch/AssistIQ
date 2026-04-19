import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Brain, MessageSquare, Sparkles, Zap, ShieldCheck, Repeat } from "lucide-react";

const Index = () => {
  return (
    <div className="min-h-screen bg-background">
      {/* Nav */}
      <header className="container flex items-center justify-between py-6">
        <Link to="/" className="flex items-center gap-2 font-display text-xl font-bold">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-hero shadow-glow">
            <Brain className="h-5 w-5 text-primary-foreground" />
          </div>
          AssistIQ
        </Link>
        <div className="flex items-center gap-2">
          <Link to="/auth">
            <Button variant="ghost">Sign in</Button>
          </Link>
          <Link to="/auth?mode=signup">
            <Button>Get started</Button>
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-mesh -z-10" />
        <div className="container py-20 md:py-32 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border bg-card px-4 py-1.5 text-sm shadow-soft">
            <Sparkles className="h-4 w-4 text-accent" />
            Powered by persistent memory
          </div>
          <h1 className="mt-6 font-display text-5xl md:text-7xl font-bold tracking-tight">
            Support that <span className="text-gradient">never forgets</span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground md:text-xl">
            AssistIQ is an AI customer support agent with long-term memory.
            Every conversation makes it smarter — so customers stop
            re-explaining their problem.
          </p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
            <Link to="/auth?mode=signup">
              <Button size="lg" className="shadow-glow">
                Try the demo <Zap className="ml-2 h-4 w-4" />
              </Button>
            </Link>
            <a href="#how">
              <Button size="lg" variant="outline">
                How it works
              </Button>
            </a>
          </div>
        </div>
      </section>

      {/* Memory in action visual */}
      <section id="how" className="container py-20">
        <div className="grid gap-6 md:grid-cols-3">
          {[
            {
              icon: MessageSquare,
              title: "1. First chat",
              body: "Customer says: 'My checkout fails on Safari'. AI helps and stores the fact in memory.",
            },
            {
              icon: Brain,
              title: "2. Memory recall",
              body: "Next visit: AI vector-searches past memory and reads the relevant facts before responding.",
            },
            {
              icon: Repeat,
              title: "3. Faster every time",
              body: "AI says: 'Earlier you had a Safari checkout issue — is this related?' No more re-explaining.",
            },
          ].map((f) => (
            <div
              key={f.title}
              className="rounded-2xl border bg-card-grad p-6 shadow-card transition-all hover:shadow-glow"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <f.icon className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Features */}
      <section className="container pb-24">
        <div className="rounded-3xl bg-hero p-10 md:p-16 text-primary-foreground shadow-glow">
          <div className="grid gap-10 md:grid-cols-2 items-center">
            <div>
              <h2 className="font-display text-3xl md:text-4xl font-bold">
                A support OS, not a chatbot
              </h2>
              <p className="mt-4 text-primary-foreground/85">
                Built on pgvector semantic memory. Every interaction is embedded,
                stored, and recalled when relevant. Your customers feel known.
              </p>
            </div>
            <ul className="space-y-3">
              {[
                "Per-customer long-term memory",
                "Vector similarity search (pgvector)",
                "Memory recall shown in chat UI",
                "Row-level secured by user",
              ].map((x) => (
                <li key={x} className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-5 w-5 text-accent" />
                  <span>{x}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <footer className="border-t py-8 text-center text-sm text-muted-foreground">
        © {new Date().getFullYear()} AssistIQ — built on Lovable Cloud
      </footer>
    </div>
  );
};

export default Index;
