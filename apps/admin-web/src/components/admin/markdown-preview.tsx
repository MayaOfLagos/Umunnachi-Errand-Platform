import type { ReactNode } from 'react';
import { Fragment } from 'react';
import { cn } from '@/lib/utils';

export interface MarkdownPreviewProps {
  body: string;
  className?: string;
}

/**
 * Safe-subset markdown for announcement previews: `#`/`##`/`###` headings, **bold**,
 * `[links](https://…)`, and `-`/`1.` lists. Builds React elements directly — no
 * `dangerouslySetInnerHTML`, so raw HTML/scripts in the body render as literal text.
 * Lifted from Chidi's growth helper. Server-safe.
 */
export function MarkdownPreview({ body, className }: MarkdownPreviewProps) {
  const blocks = parseBlocks(body);
  if (blocks.length === 0) {
    return (
      <p className={cn('text-muted-foreground text-sm italic', className)}>
        Nothing to preview yet.
      </p>
    );
  }
  return (
    <div
      data-slot="markdown-preview"
      className={cn('flex flex-col gap-2 text-sm leading-relaxed', className)}
    >
      {blocks.map((block, i) => renderBlock(block, i))}
    </div>
  );
}

type Block =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'paragraph'; text: string };

const HEADING = /^(#{1,3})\s+(.*)$/;
const LIST_ITEM = /^\s*([-*]|\d+\.)\s+(.*)$/;

function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';

    if (line.trim() === '') {
      i += 1;
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      const level = Math.min(3, Math.max(1, heading[1]?.length ?? 1)) as 1 | 2 | 3;
      blocks.push({ kind: 'heading', level, text: heading[2] ?? '' });
      i += 1;
      continue;
    }

    const listMatch = LIST_ITEM.exec(line);
    if (listMatch) {
      const ordered = /\d+\./.test(listMatch[1] ?? '');
      const items: string[] = [];
      while (i < lines.length) {
        const m = LIST_ITEM.exec(lines[i] ?? '');
        if (!m) break;
        items.push(m[2] ?? '');
        i += 1;
      }
      blocks.push({ kind: 'list', ordered, items });
      continue;
    }

    const paraLines: string[] = [];
    while (i < lines.length) {
      const l = lines[i] ?? '';
      if (l.trim() === '' || HEADING.test(l) || LIST_ITEM.test(l)) break;
      paraLines.push(l);
      i += 1;
    }
    blocks.push({ kind: 'paragraph', text: paraLines.join(' ') });
  }

  return blocks;
}

function renderBlock(block: Block, key: number): ReactNode {
  if (block.kind === 'heading') {
    const Tag = `h${Math.min(block.level + 2, 5)}` as 'h3' | 'h4' | 'h5';
    const sizeClass =
      block.level === 1
        ? 'text-base font-semibold'
        : block.level === 2
          ? 'text-sm font-semibold'
          : 'text-sm font-medium';
    return (
      <Tag key={key} className={sizeClass}>
        {renderInline(block.text)}
      </Tag>
    );
  }
  if (block.kind === 'list') {
    const ListTag = block.ordered ? 'ol' : 'ul';
    return (
      <ListTag
        key={key}
        className={cn('ml-5 flex flex-col gap-1', block.ordered ? 'list-decimal' : 'list-disc')}
      >
        {block.items.map((item, i) => (
          <li key={i}>{renderInline(item)}</li>
        ))}
      </ListTag>
    );
  }
  return (
    <p key={key} className="text-pretty">
      {renderInline(block.text)}
    </p>
  );
}

/** Bold + https links only; everything else is literal text. */
function renderInline(text: string): ReactNode {
  const pattern = /\*\*(.+?)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(<Fragment key={key++}>{text.slice(lastIndex, match.index)}</Fragment>);
    }
    if (match[1] !== undefined) {
      nodes.push(<strong key={key++}>{match[1]}</strong>);
    } else if (match[2] !== undefined && match[3] !== undefined) {
      nodes.push(
        <a
          key={key++}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline underline-offset-2"
        >
          {match[2]}
        </a>,
      );
    }
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < text.length) nodes.push(<Fragment key={key++}>{text.slice(lastIndex)}</Fragment>);
  return nodes;
}
