import { marked } from 'marked';

// Only render trusted, bundled content with this. User text is shown as plain text elsewhere.
export default function Markdown({ text, className = '' }: { text: string; className?: string }) {
  return <div className={`prose ${className}`} dangerouslySetInnerHTML={{ __html: marked.parse(text, { async: false }) as string }} />;
}
