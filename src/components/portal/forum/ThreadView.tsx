"use client";

// One thread: the opening post, its replies oldest first, attachments, the
// reply box and inline editing. Every flag (canEdit, canRemove, canModerate,
// canReply, canRestore) comes from the loader; nothing is recomputed here.
import Link from "next/link";
import { useState } from "react";
import type { ThreadDetail } from "@/lib/portal/forum/load";
import { type ReactionSummary, summarize } from "@/lib/portal/forum/reactions";
import type { ReplyEntry, ThreadEntry } from "@/lib/portal/forum/view";
import { Avatar } from "../Avatar";
import { Badge, pageClass } from "../ui";
import { ForumAttachments } from "./ForumAttachments";
import { ModerationBar } from "./ModerationBar";
import { ReactionBar } from "./ReactionBar";
import { MetaLine } from "./MetaLine";
import { ReplyForm } from "./ReplyForm";
import { type FormPreview, ThreadForm } from "./ThreadForm";
import { unbreakableName } from "@/lib/portal/names";

const BACK =
  "inline-flex min-h-11 items-center gap-1 rounded text-sm font-semibold text-burgundy underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

/** Body HTML only ever comes from renderPostMarkdown (escaped; https:/mailto: Markdown links and http(s)/www. autolinks only). */
function Body({ html }: { html: string }) {
  return (
    <div
      className="mt-3 max-w-[60ch] space-y-3 text-pretty text-darktext [overflow-wrap:anywhere] [&_a]:font-semibold [&_a]:text-burgundy [&_a]:rounded [&_a]:underline [&_a]:underline-offset-4 [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-navy [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/** Shown to admins in place of a removed post, with the original behind a disclosure. */
function Removed({ entry }: { entry: { html: string; authorId: string | null; removedBy: string | null } }) {
  const byAuthor = entry.removedBy !== null && entry.removedBy === entry.authorId;
  return (
    <div className="mt-3 rounded border border-dashed border-burgundy/40 bg-offwhite px-4 py-3">
      <p className="font-semibold text-burgundy">{byAuthor ? "Removed by the author" : "Removed by an admin"}</p>
      <p className="text-sm text-pretty text-subtext">Only admins see this. Staff don’t see the post at all.</p>
      <details className="mt-2">
        <summary className="inline-flex min-h-11 cursor-pointer items-center rounded text-sm font-semibold text-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy">
          Show what was removed
        </summary>
        <Body html={entry.html} />
      </details>
    </div>
  );
}

type MetaProps = { author: string; known: boolean; avatarUrl: string | null; postedOn: string; edited: boolean; prefix?: string };

function Meta({ author, known, avatarUrl, postedOn, edited, prefix }: MetaProps) {
  return (
    // 12px under the thread title, so the meta never reads as part of it.
    <div className={`${prefix ? "mt-3" : "mt-1"} flex items-center gap-3`}>
      <Avatar name={author} src={avatarUrl} size="md" unknown={!known} />
      <MetaLine
        className="min-w-0 text-sm text-pretty text-subtext"
        parts={[
          ...(prefix ? [{ key: "category", content: prefix, className: "font-semibold text-burgundy" }] : []),
          { key: "author", content: <span className="font-semibold text-navy">{unbreakableName(author)}</span> },
          { key: "posted", content: postedOn },
          ...(edited ? [{ key: "edited", content: "Edited", className: "italic" }] : []),
        ]}
      />
    </div>
  );
}

// canReply is the thread's: storage only takes a reply's file while its author
// may still reply there (portal_forum_insert), so a locked thread hides Attach.
type Shared = { basePath: string; listHref: string; inert: boolean; canModerate: boolean; canReply: boolean };

const NO_REACTIONS = summarize([], "");

function ThreadPost({ thread, shared, reactions }: { thread: ThreadEntry; shared: Shared; reactions: ReactionSummary[] }) {
  const [editing, setEditing] = useState(false);
  return (
    <article aria-labelledby="thread-title" className="min-w-0 rounded-lg bg-white p-6 shadow-sm ring-1 ring-navy/5 sm:p-7">
      {thread.pinned || thread.locked ? (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {thread.pinned ? (
            <Badge tone="gold" dot>
              Pinned
            </Badge>
          ) : null}
          {thread.locked ? <Badge>Locked</Badge> : null}
        </div>
      ) : null}
      <h1 id="thread-title" className="font-[family-name:var(--font-display)] text-3xl text-balance text-navy [overflow-wrap:anywhere] sm:text-4xl">
        {thread.title}
      </h1>
      <Meta
        prefix={thread.categoryLabel}
        author={thread.author}
        known={thread.authorKnown}
        avatarUrl={thread.authorAvatarUrl}
        postedOn={thread.postedOn}
        edited={thread.edited}
      />
      {thread.removed ? (
        <Removed entry={thread} />
      ) : editing ? (
        <div className="mt-5">
          <ThreadForm
            basePath={shared.basePath}
            threadId={thread.id}
            initial={{ category: thread.category, title: thread.title, body: thread.source ?? "" }}
            onDone={() => setEditing(false)}
            preview={shared.inert ? {} : undefined}
          />
        </div>
      ) : (
        <Body html={thread.html} />
      )}
      {thread.removed ? null : <ForumAttachments threadId={thread.id} attachments={thread.attachments} canAttach={thread.canAttach} preview={shared.inert} />}
      {thread.removed || editing ? null : (
        <ReactionBar threadId={thread.id} summary={reactions} label="Reactions to the opening post" inert={shared.inert} />
      )}
      {editing ? null : (
        <ModerationBar
          kind="thread"
          id={thread.id}
          label="Thread actions"
          flags={thread}
          listHref={shared.listHref}
          onEdit={() => setEditing(true)}
          preview={shared.inert}
        />
      )}
    </article>
  );
}

function ReplyPost({ reply, shared, reactions }: { reply: ReplyEntry; shared: Shared; reactions: ReactionSummary[] }) {
  const [editing, setEditing] = useState(false);
  return (
    <article aria-label={`Reply from ${reply.author}`} id={`reply-${reply.id}`} className="min-w-0 scroll-mt-6 rounded-lg bg-white p-5 shadow-sm ring-1 ring-navy/5 sm:p-6">
      <Meta author={reply.author} known={reply.authorKnown} avatarUrl={reply.authorAvatarUrl} postedOn={reply.postedOn} edited={reply.edited} />
      {reply.removed ? (
        <Removed entry={reply} />
      ) : editing ? (
        <div className="mt-4">
          <ReplyForm
            threadId={reply.threadId}
            replyId={reply.id}
            initialBody={reply.source ?? ""}
            onDone={() => setEditing(false)}
            preview={shared.inert ? {} : undefined}
          />
        </div>
      ) : (
        <Body html={reply.html} />
      )}
      {reply.removed ? null : (
        <ForumAttachments threadId={reply.threadId} replyId={reply.id} attachments={reply.attachments} canAttach={reply.canAttach && shared.canReply} preview={shared.inert} />
      )}
      {reply.removed || editing ? null : (
        <ReactionBar
          threadId={reply.threadId}
          replyId={reply.id}
          summary={reactions}
          label={`Reactions to ${reply.author}’s reply`}
          inert={shared.inert}
        />
      )}
      {editing ? null : (
        <ModerationBar
          kind="reply"
          id={reply.id}
          label={`Actions for ${reply.author}’s reply`}
          flags={{ canEdit: reply.canEdit, canRemove: reply.canRemove, canModerate: reply.canRestore || shared.canModerate, removed: reply.removed }}
          listHref={shared.listHref}
          onEdit={() => setEditing(true)}
          preview={shared.inert}
        />
      )}
    </article>
  );
}

type Props = {
  data: ThreadDetail;
  basePath: string;
  /** The list to go back to. Defaults to basePath. */
  listHref?: string;
  /** Dev preview only: every control is inert; `reply` sets the reply box's shown result. */
  preview?: { reply?: FormPreview };
};

export function ThreadView({ data, basePath, listHref, preview }: Props) {
  const { thread, replies } = data;
  const back = listHref ?? basePath;
  const shared: Shared = { basePath, listHref: back, inert: Boolean(preview), canModerate: thread.canModerate, canReply: thread.canReply };
  const count = replies.length === 1 ? "1 reply" : `${replies.length} replies`;
  return (
    <div className={pageClass("4xl")}>
      <Link href={back} className={BACK}>
        <span aria-hidden="true">←</span> All threads
      </Link>
      <div className="mt-3 space-y-6">
        <ThreadPost thread={thread} shared={shared} reactions={data.reactions?.thread ?? NO_REACTIONS} />
        <section aria-labelledby="thread-replies" className="space-y-4">
          <h2 id="thread-replies" className="font-[family-name:var(--font-display)] text-2xl text-balance text-navy">
            {count}
          </h2>
          {replies.length > 0 ? (
            <ol className="space-y-4">
              {replies.map((r) => (
                <li key={r.id}>
                  <ReplyPost reply={r} shared={shared} reactions={data.reactions?.replies[r.id] ?? NO_REACTIONS} />
                </li>
              ))}
            </ol>
          ) : null}
          {data.moreReplies ? <p className="text-sm text-subtext">Showing the first 500 replies.</p> : null}
        </section>
        {thread.locked && !thread.removed ? (
          <p className="flex items-center gap-2 rounded border border-silver bg-white px-4 py-3 font-semibold text-navy">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} className="h-5 w-5 shrink-0 text-burgundy" aria-hidden="true" focusable="false">
              <path d="M6 11h12v10H6V11Zm2.5 0V7.5a3.5 3.5 0 0 1 7 0V11" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            This thread is locked.
            {thread.canReply ? <span className="font-normal text-subtext"> Admins can still reply.</span> : null}
          </p>
        ) : null}
        {thread.canReply ? (
          <section aria-labelledby="thread-reply" className="rounded-lg bg-white p-6 shadow-sm ring-1 ring-navy/5 sm:p-7">
            <h2 id="thread-reply" className="sr-only">
              Reply
            </h2>
            <ReplyForm threadId={thread.id} preview={preview ? (preview.reply ?? {}) : undefined} />
          </section>
        ) : null}
      </div>
    </div>
  );
}
