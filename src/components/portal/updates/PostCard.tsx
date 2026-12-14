import Link from "next/link";
import type { PostEntry } from "@/lib/portal/updates/view";
import { FileUpload } from "../FileUpload";
import { FileActions } from "../files/FileActions";
import { MetaLine } from "../forum/MetaLine";
import { Badge, buttonClass } from "../ui";
import { PinButton } from "./PinButton";

const CHANNEL_LINK =
  "rounded font-semibold text-burgundy underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

/**
 * The rendered body. `html` only ever comes from renderPostMarkdown, which
 * escapes all raw HTML and allows only https: and mailto: links.
 */
function PostBody({ html }: { html: string }) {
  return (
    <div
      className="mt-3 max-w-[60ch] space-y-3 text-darktext [overflow-wrap:anywhere] [&_a]:font-semibold [&_a]:text-burgundy [&_a]:underline [&_a]:underline-offset-4 [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function Attachments({ post }: { post: PostEntry }) {
  if (post.attachments.length === 0) return null;
  return (
    <div className="mt-5 border-t border-silver/60 pt-4">
      <h4 className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">Attachments</h4>
      <ul className="mt-2 divide-y divide-silver/60">
        {post.attachments.map((a) => (
          <li key={a.id} className="flex flex-col gap-2 py-3 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="font-semibold text-navy [overflow-wrap:anywhere]">{a.name}</p>
              <p className="text-sm text-subtext">
                {a.kind} · {a.size}
              </p>
            </div>
            <FileActions fileId={a.id} name={a.name} canDelete={false} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Attaching is for the update's author only, into the folder the loader cleared. */
function AttachControl({ post }: { post: PostEntry }) {
  if (!post.attach) return null;
  return (
    <details className="group mt-4 rounded border border-silver/70 bg-offwhite/50 px-4 py-2 open:pb-4">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="inline-block text-burgundy transition-transform duration-200 group-open:rotate-90 motion-reduce:transition-none">
          ▸
        </span>
        Attach a file
      </summary>
      <p className="mb-3 text-xs text-subtext">Files you attach are saved to {post.attach.folderName} in the file library.</p>
      <FileUpload folderId={post.attach.folderId} folderName={post.attach.folderName} postId={post.id} />
    </details>
  );
}

type Props = {
  post: PostEntry;
  /** h2 on the feed, h3 inside a ministry page section. */
  headingLevel?: 2 | 3;
  /** Hide the channel link on a ministry's own page. */
  showChannel?: boolean;
};

export function PostCard({ post, headingLevel = 2, showChannel = true }: Props) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const headingId = `post-${post.id}-title`;
  const channel = post.ministrySlug ? (
    <Link href={`/portal/ministries/${post.ministrySlug}`} className={CHANNEL_LINK}>
      {post.channel}
    </Link>
  ) : (
    <span className="font-semibold text-burgundy">{post.channel}</span>
  );
  return (
    <article
      id={`post-${post.id}`}
      aria-labelledby={headingId}
      className={`min-w-0 scroll-mt-6 rounded-lg bg-white p-6 shadow-sm ring-1 target:ring-2 target:ring-gold-deep sm:p-7 ${post.pinned ? "ring-gold/60" : "ring-navy/5"}`}
    >
      {post.pinned || post.churchWide || post.priority ? (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {post.pinned ? (
            <Badge tone="gold" dot>
              Pinned
            </Badge>
          ) : null}
          {post.churchWide ? <Badge tone="navy">Church-wide</Badge> : null}
          {post.priority ? <Badge tone="burgundy">{post.priority}</Badge> : null}
        </div>
      ) : null}
      <Heading id={headingId} className="font-[family-name:var(--font-display)] text-2xl text-navy [overflow-wrap:anywhere]">
        {post.title}
      </Heading>
      <MetaLine
        className="mt-1 text-sm text-subtext"
        parts={[
          ...(showChannel && !post.churchWide ? [{ key: "channel", content: channel }] : []),
          { key: "author", content: post.author },
          { key: "posted", content: post.postedOn },
          ...(post.edited ? [{ key: "edited", content: "Edited", className: "italic" }] : []),
        ]}
      />
      <PostBody html={post.html} />
      <Attachments post={post} />
      <AttachControl post={post} />
      {post.canEdit || post.canPin ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-silver/60 pt-3">
          {post.canEdit ? (
            <Link href={`/portal/updates/${post.id}/edit`} className={buttonClass("quiet")} aria-label={`Edit “${post.title}”`}>
              Edit
            </Link>
          ) : null}
          {post.canPin ? <PinButton postId={post.id} title={post.title} pinned={post.pinned} /> : null}
        </div>
      ) : null}
    </article>
  );
}
