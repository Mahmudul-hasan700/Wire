"use client";

import {
  ArchiveRestore,
  FlaskConical,
  Menu,
  Play,
  Terminal,
} from "lucide-react";
import type { Environment } from "@/lib/types";
import { EnvironmentSwitcher } from "./environment-switcher";

interface TopBarProps {
  environments: Environment[];
  activeEnvironmentId: string;
  onSelectEnvironment: (id: string) => void;
  onCreateEnvironment: (env: Environment) => void;
  onRenameEnvironment: (id: string, name: string) => void;
  onDeleteEnvironment: (id: string) => void;
  onOpenSidebar: () => void;
  onOpenWorkspace: () => void;
  onOpenRunner: () => void;
  /** Present only in local mode. */
  onOpenMocks?: () => void;
}

export function TopBar({
  environments,
  activeEnvironmentId,
  onSelectEnvironment,
  onCreateEnvironment,
  onRenameEnvironment,
  onDeleteEnvironment,
  onOpenSidebar,
  onOpenWorkspace,
  onOpenRunner,
  onOpenMocks,
}: TopBarProps) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-surface-1 px-3">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenSidebar}
          aria-label="Open history sidebar"
          className="rounded-md p-1.5 text-fg-muted hover:bg-surface-2 hover:text-fg md:hidden"
        >
          <Menu className="h-4.5 w-4.5" />
        </button>

        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md border border-success/40 bg-success-dim">
            <Terminal className="h-4 w-4 text-success" strokeWidth={2.5} />
          </div>
          <span className="font-mono text-sm font-semibold tracking-wide text-fg">
            wire
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onOpenRunner}
          title="Collection runner"
          aria-label="Collection runner"
          className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1 font-mono text-xs text-fg-muted hover:border-border-strong hover:text-fg"
        >
          <Play className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Run</span>
        </button>
        {onOpenMocks && (
          <button
            type="button"
            onClick={onOpenMocks}
            title="Local mock server"
            aria-label="Local mock server"
            className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1 font-mono text-xs text-fg-muted hover:border-border-strong hover:text-fg"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Mocks</span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenWorkspace}
          title="Import / export"
          aria-label="Import or export"
          className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1 font-mono text-xs text-fg-muted hover:border-border-strong hover:text-fg"
        >
          <ArchiveRestore className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Import / export</span>
        </button>
        <EnvironmentSwitcher
          environments={environments}
          activeId={activeEnvironmentId}
          onSelect={onSelectEnvironment}
          onCreate={onCreateEnvironment}
          onRename={onRenameEnvironment}
          onDelete={onDeleteEnvironment}
        />
      </div>
    </header>
  );
}
