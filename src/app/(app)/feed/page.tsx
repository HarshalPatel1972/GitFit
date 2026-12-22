"use client"

import { useState, useMemo, useCallback } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useSession } from "next-auth/react"
import {
  ExternalLink,
  Search,
  Clock,
  MessageSquare,
  X,
} from "lucide-react"
import { ConfirmDialog } from "@/components/ui/ConfirmDialog"
import { useSettings } from "@/hooks/useSettings"
import { Select } from "@/components/ui/Select"
import { fetchIssuesPage, fetchPRsPage } from "@/lib/github/feed"
import { fetchAllPages, runBulk, handleSessionExpiry, errorMessage } from "@/lib/client-actions"
import { ErrorState } from "@/components/ui/ErrorState"
import { BulkProgress } from "@/components/ui/BulkProgress"
import { bulkCloseIssues } from "@/lib/actions/feed"
import { useSelection } from "@/hooks/useSelection"
import { useToast } from "@/components/ui/Toast"
import { useSelectionShortcuts } from "@/hooks/useSelectionShortcuts"
import type { FeedItem } from "@/types"

type FeedTab = "prs" | "issues" | "stale"

export default function FeedPage() {
  const { status } = useSession()
  const { addToast } = useToast()

  const queryClient = useQueryClient()
  // Issues and PRs are capped at 1,000 each (GitHub search returns no more than that)
  const issuesQuery = useQuery({
    queryKey: ["issues"],
    queryFn: () => fetchAllPages(fetchIssuesPage, { maxPages: 10 }),
    enabled: status === "authenticated",
  })
  const prsQuery = useQuery({
    queryKey: ["prs"],
    queryFn: () => fetchAllPages(fetchPRsPage, { maxPages: 10 }),
    enabled: status === "authenticated",
  })
  const issues = issuesQuery.data?.items
  const prs = prsQuery.data?.items
  const issuesLoading = issuesQuery.isLoading
  const prsLoading = prsQuery.isLoading

  const [tab, setTab] = useState<FeedTab>("prs")
  const [search, setSearch] = useState("")
  const [repoFilter, setRepoFilter] = useState("")
  const [sort, setSort] = useState<"updated" | "created">("updated")
  const { settings } = useSettings()
  const [thresholdOverride, setStaleThreshold] = useState<number | null>(null)
  const staleThreshold = thresholdOverride ?? settings.staleThreshold
  const [bulkLoading, setBulkLoading] = useState(false)
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null)
  const [showCloseConfirm, setShowCloseConfirm] = useState(false)
  const [closeComment, setCloseComment] = useState("Closing as stale. Feel free to reopen if this is still relevant.")

  // All unique repos across issues + PRs
  const repos = useMemo(() => {
    const all = [...(issues || []), ...(prs || [])]
    const unique = new Set(all.map((i) => i.repo.full_name))
    return Array.from(unique).sort()
  }, [issues, prs])

  // Stale issues: no activity (comments, edits, labels) within the threshold
  const staleIssues = useMemo(() => {
    if (!issues) return []
    const threshold = new Date()
    threshold.setDate(threshold.getDate() - staleThreshold)
    return issues.filter((i) => new Date(i.updated_at) < threshold)
  }, [issues, staleThreshold])

  // Current tab items
  const currentItems = useMemo(() => {
    let items: FeedItem[] = []
    if (tab === "prs") items = prs || []
    else if (tab === "issues") items = issues || []
    else items = staleIssues

    // Apply filters
    return items
      .filter((item) => {
        if (search) {
          const q = search.toLowerCase()
          if (!item.title.toLowerCase().includes(q) && !item.repo.full_name.toLowerCase().includes(q))
            return false
        }
        if (repoFilter && item.repo.full_name !== repoFilter) return false
        return true
      })
      .sort((a, b) => {
        const key = sort === "updated" ? "updated_at" : "created_at"
        return new Date(b[key]).getTime() - new Date(a[key]).getTime()
      })
  }, [tab, prs, issues, staleIssues, search, repoFilter, sort])

  const allIds = useMemo(() => currentItems.map((i) => String(i.id)), [currentItems])
  const { selectedIds, selectedCount, hasSelection, toggle, selectAll, deselectAll, isSelected } = useSelection()

  useSelectionShortcuts({ allIds, selectAll, deselectAll, searchInputId: "search-feed" })

  const handleBulkClose = useCallback(async () => {
    if (selectedCount === 0 || !issues) return
    setBulkLoading(true)
    const selectedIssues = issues
      .filter((i) => selectedIds.has(String(i.id)))
      .map((i) => ({ owner: i.repo.owner, repo: i.repo.name, number: i.number }))

    try {
      const result = await runBulk(selectedIssues, (batch) => bulkCloseIssues(batch, closeComment), {
        nameOf: (i) => `${i.owner}/${i.repo}#${i.number}`,
        onProgress: (done, total) => setBulkProgress({ done, total }),
      })
      if (result.succeeded.length > 0) {
        const closed = new Set(result.succeeded)
        queryClient.setQueryData(
          ["issues"],
          (old: { items: FeedItem[]; truncated: boolean } | undefined) =>
            old && {
              ...old,
              items: old.items.filter((i) => !closed.has(`${i.repo.full_name}#${i.number}`)),
            }
        )
        addToast({ type: "success", message: `Closed ${result.succeeded.length} issue${result.succeeded.length === 1 ? "" : "s"}` })
      }
      if (result.failed.length > 0) {
        const shown = result.failed.slice(0, 3).map((f) => `${f.name} (${f.error})`).join(", ")
        const more = result.failed.length > 3 ? ` and ${result.failed.length - 3} more` : ""
        addToast({ type: "error", message: `Failed: ${shown}${more}`, duration: 8000 })
      }
      deselectAll()
    } catch (err) {
      if (handleSessionExpiry(err)) return
      addToast({ type: "error", message: `Failed to close issues: ${errorMessage(err)}` })
    } finally {
      setBulkLoading(false)
      setBulkProgress(null)
    }
  }, [selectedIds, selectedCount, issues, closeComment, queryClient, addToast, deselectAll])

  const selectedIssueNames = useMemo(
    () =>
      (issues || [])
        .filter((i) => selectedIds.has(String(i.id)))
        .map((i) => `${i.repo.full_name}#${i.number} ${i.title}`),
    [issues, selectedIds]
  )

  const isLoading = issuesLoading || prsLoading
  const activeQuery = tab === "prs" ? prsQuery : issuesQuery

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: 8, animation: "fadeInDown 300ms ease-out both" }}>
        <p className="eyebrow">Issues &amp; PRs</p>
        <h1 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-3xl)", fontWeight: 700, marginBottom: 8 }}>
          Close what&apos;s stale
        </h1>
      </div>

      {/* Tabs */}
      <div style={{
        display: "flex", gap: 2, marginBottom: 16,
        animation: "fadeInDown 300ms ease-out 60ms both",
      }}>
        {([
          { key: "prs" as FeedTab, label: "Open PRs", count: prs?.length },
          { key: "issues" as FeedTab, label: "Open Issues", count: issues?.length },
          { key: "stale" as FeedTab, label: "Stale Issues", count: staleIssues.length },
        ]).map((t) => (
          <button
            key={t.key}
            onClick={() => { setTab(t.key); deselectAll() }}
            className={`feed-tab ${tab === t.key ? "is-active" : ""}`}
            aria-pressed={tab === t.key}
            style={{
              padding: "8px 16px", fontSize: "var(--text-sm)", fontWeight: tab === t.key ? 600 : 400,
              borderBottom: tab === t.key ? "2px solid var(--accent-primary)" : "2px solid transparent",
              transition: "all var(--transition-fast)",
              background: "transparent",
            }}
          >
            {t.label} {t.count !== undefined && (
              <span style={{
                marginLeft: 6, padding: "1px 6px", borderRadius: "var(--radius-full)",
                fontSize: "var(--text-xs)", background: tab === t.key ? "var(--accent-glow)" : "var(--bg-elevated)",
                color: tab === t.key ? "var(--accent-primary)" : "var(--text-muted)",
              }}>
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div style={{
        display: "flex", alignItems: "center", gap: 10, padding: "8px 0",
        borderBottom: "1px solid var(--border-subtle)", marginBottom: 16,
        flexWrap: "wrap",
      }}>
        <div style={{
          display: "flex", alignItems: "center", gap: 6, background: "var(--bg-elevated)",
          borderRadius: "var(--radius-md)", padding: "6px 12px",
          border: "1px solid var(--border-subtle)", flex: "0 1 220px", minWidth: 140,
        }}>
          <Search size={14} color="var(--text-muted)" />
          <input
            id="search-feed" type="text" aria-label="Search issues and pull requests" placeholder="Search..." value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ flex: 1, fontSize: "var(--text-sm)", color: "var(--text-primary)", minWidth: 0 }}
          />
        </div>

        <Select
          value={repoFilter}
          onChange={setRepoFilter}
          options={[
            { value: "", label: "All Repos" },
            ...repos.map((r) => ({ value: r, label: r })),
          ]}
          variant="pill"
        />

        <Select
          value={sort}
          onChange={(val) => setSort(val as "updated" | "created")}
          options={[
            { value: "updated", label: "Updated" },
            { value: "created", label: "Created" },
          ]}
          variant="pill"
        />

        {tab === "stale" && (
          <Select
            value={staleThreshold}
            onChange={(val) => setStaleThreshold(val)}
            options={[
              { value: 30, label: "30 days" },
              { value: 60, label: "60 days" },
              { value: 90, label: "90 days" },
            ]}
            variant="pill"
          />
        )}
      </div>

      {/* Errors and truncation */}
      {activeQuery.isError && (
        <ErrorState
          error={activeQuery.error}
          onRetry={() => activeQuery.refetch()}
        />
      )}
      {activeQuery.data?.truncated && (
        <p style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)", marginBottom: 12 }}>
          Showing the 1,000 most recently updated {tab === "prs" ? "pull requests" : "issues"}.
        </p>
      )}

      {/* Loading */}
      {isLoading && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="animate-shimmer" style={{
              height: 72, borderRadius: "var(--radius-lg)",
              animation: `fadeInUp 250ms ease-out ${i * 40}ms both`,
            }} />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!isLoading && !activeQuery.isError && currentItems.length === 0 && (
        <div style={{ textAlign: "center", padding: "60px 20px", animation: "fadeIn 300ms ease-out both" }}>
          <div style={{ fontSize: 40, marginBottom: 16, opacity: 0.5 }}>
            {tab === "stale" ? "✓" : "📭"}
          </div>
          <p style={{ fontSize: "var(--text-lg)", fontWeight: 600, color: "var(--text-secondary)", marginBottom: 8 }}>
            {tab === "stale" ? "All clear." : tab === "prs" ? "No open pull requests." : "No open issues."}
          </p>
          <p style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)" }}>
            {tab === "stale" ? "No stale issues across your repositories." : "Nothing to show right now."}
          </p>
        </div>
      )}

      {/* Feed list */}
      {currentItems.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {currentItems.map((item, i) => (
            <FeedItemCard
              key={item.id}
              item={item}
              isSelected={isSelected(String(item.id))}
              showCheckbox={hasSelection || tab === "stale"}
              onToggle={(e) => toggle(String(item.id), allIds, e.shiftKey)}
              delay={Math.min(i, 10) * 30}
            />
          ))}
        </div>
      )}

      {/* Bulk action bar */}
      {hasSelection && (tab === "issues" || tab === "stale") && (
        <div style={{
          position: "fixed", bottom: 24, left: "50%", transform: "translateX(-50%)",
          background: "var(--bg-elevated)", border: "1px solid var(--border-strong)",
          borderRadius: "var(--radius-xl)", padding: "12px 20px",
          display: "flex", alignItems: "center", gap: 12,
          boxShadow: "var(--shadow-lg)", backdropFilter: "blur(12px)", zIndex: 100,
          animation: "bulkBarAppear 350ms cubic-bezier(0.34, 1.56, 0.64, 1) both",
        }}>
          <span style={{ fontSize: "var(--text-sm)", fontWeight: 600, color: "var(--accent-primary)", fontFamily: "var(--font-mono)" }}>
            {selectedCount} selected
          </span>
          <div style={{ width: 1, height: 20, background: "var(--border-default)" }} />
          <button
            onClick={() => setShowCloseConfirm(true)}
            disabled={bulkLoading}
            className="feed-bulk__close"
          >
            <MessageSquare size={15} /> Close Issues
          </button>
          <button onClick={deselectAll} aria-label="Clear selection" style={{ color: "var(--text-muted)", padding: 4 }}>
            <X size={14} />
          </button>
          <style>{`
            @keyframes bulkBarAppear {
              from { transform: translateX(-50%) translateY(120%); opacity: 0; }
              to { transform: translateX(-50%) translateY(0); opacity: 1; }
            }
          `}</style>
        </div>
      )}

      {bulkProgress && bulkProgress.total > 10 && (
        <BulkProgress done={bulkProgress.done} total={bulkProgress.total} />
      )}

      {showCloseConfirm && (
        <ConfirmDialog
          title={`Close ${selectedIssueNames.length} issue${selectedIssueNames.length === 1 ? "" : "s"}?`}
          items={selectedIssueNames}
          confirmLabel="Close issues"
          onCancel={() => setShowCloseConfirm(false)}
          onConfirm={() => {
            setShowCloseConfirm(false)
            handleBulkClose()
          }}
        >
          <label htmlFor="close-comment" style={{ display: "block", marginBottom: 6 }}>
            Comment to post before closing (leave empty to close silently):
          </label>
          <textarea
            id="close-comment"
            value={closeComment}
            onChange={(e) => setCloseComment(e.target.value)}
            rows={3}
            style={{
              width: "100%", padding: "10px 12px", resize: "vertical",
              background: "var(--bg-surface)", border: "1px solid var(--border-default)",
              borderRadius: "var(--radius-md)", color: "var(--text-primary)",
              fontSize: "var(--text-sm)", fontFamily: "inherit",
            }}
          />
        </ConfirmDialog>
      )}
    </div>
  )
}

function FeedItemCard({
  item, isSelected, showCheckbox, onToggle, delay = 0,
}: {
  item: FeedItem; isSelected: boolean; showCheckbox: boolean;
  onToggle: (e: React.MouseEvent) => void; delay?: number;
}) {
  const timeSince = getTimeSince(item.updated_at)
  const kind = item.type === "pr" ? "pull request" : "issue"

  return (
    <article
      className={`feed-item ${isSelected ? "is-selected" : ""}`}
      style={{ animationDelay: `${delay}ms` }}
      onClick={onToggle}
    >
      {/* A real checkbox control, so keyboard and screen reader users can select items too.
          Outside selection mode it stays out of sight until it gets keyboard focus. */}
      <button
        type="button"
        role="checkbox"
        aria-checked={isSelected}
        aria-label={`Select ${kind} #${item.number} in ${item.repo.full_name}: ${item.title}`}
        className={`select-check ${showCheckbox || isSelected ? "" : "is-concealed"}`}
        onClick={(e) => {
          e.stopPropagation()
          onToggle(e)
        }}
      >
        <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      <div className="feed-item__body">
        <div className="feed-item__meta">
          <span className="feed-item__repo">{item.repo.full_name}</span>
          <span className={`feed-item__kind feed-item__kind--${item.type === "pr" ? "pr" : "issue"}`}>
            {item.type === "pr" ? "PR" : "Issue"} #{item.number}
          </span>
        </div>

        <a
          href={item.html_url} target="_blank" rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="feed-item__title"
        >
          {item.title}
          <ExternalLink size={10} style={{ opacity: 0.4 }} aria-hidden="true" />
        </a>

        {item.labels.length > 0 && (
          <div className="feed-item__labels">
            {item.labels.slice(0, 4).map((label) => (
              <span key={label.name} className="feed-item__label" style={{
                background: `#${label.color}22`, color: `#${label.color}`,
                border: `1px solid #${label.color}44`,
              }}>
                {label.name}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="feed-item__time">
        <Clock size={11} aria-hidden="true" />
        {timeSince}
      </div>
    </article>
  )
}

function getTimeSince(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime()
  const days = Math.floor(diff / 86400000)
  if (days < 1) return "today"
  if (days === 1) return "yesterday"
  if (days < 30) return `${days}d ago`
  if (days < 365) return `${Math.floor(days / 30)}mo ago`
  return `${Math.floor(days / 365)}y ago`
}
