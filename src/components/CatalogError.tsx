import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { RefreshCw } from "lucide-react";
import { Navbar } from "./Navbar";

export function CatalogError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  const queries = useQueryErrorResetBoundary();
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="page-width flex min-h-[70svh] flex-col items-center justify-center gap-4 pt-24 text-center">
        <h1 role="alert" className="text-2xl font-bold">
          We couldn’t load these titles
        </h1>
        <button
          type="button"
          onClick={() => {
            queries.reset();
            reset();
            void router.invalidate();
          }}
          className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-bold text-black hover:bg-white"
        >
          <RefreshCw className="size-4" /> Try again
        </button>
      </main>
    </div>
  );
}
