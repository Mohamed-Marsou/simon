import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import s from './Markdown.module.scss'

// Formatted replies and reports. Links open in your browser, never inside the app.
export function Markdown({ text }: { text: string }) {
  return (
    <div className={s.md}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
        a: ({ href, children }) => <a href={href} title={href} onClick={(e) => { e.preventDefault(); if (href) void window.simon.openLink(href) }}>{children}</a>,
        img: ({ alt }) => <span>{alt}</span>
      }}>{text}</ReactMarkdown>
    </div>
  )
}
