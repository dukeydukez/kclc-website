// A post's rendered body, styled the same wherever it appears: thread pages and
// the Word This Week preview. `html` only ever comes from renderPostMarkdown
// (escaped; https:/mailto: Markdown links and http(s)/www. autolinks only).
export function PostBody({ html }: { html: string }) {
  return (
    <div
      className="mt-3 max-w-[60ch] space-y-3 text-pretty text-darktext [overflow-wrap:anywhere] [&_a]:font-semibold [&_a]:text-burgundy [&_a]:rounded [&_a]:underline [&_a]:underline-offset-4 [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-navy [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
