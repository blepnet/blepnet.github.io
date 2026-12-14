import { Check, Copy } from 'lucide-react';
import React, { useState } from 'react';
import { isValidUsername, normalizeUsername } from '../utils/textHelpers';
import { EmojiText } from './EmojiText';

export type MarkdownVariant = 'post' | 'doc';

interface MarkdownContentProps {
  content: string;
  variant?: MarkdownVariant;
  onSelectHashtag?: (tag: string) => void;
  onOpenProfile?: (username: string) => void;
  className?: string;
}

export function isSafeMarkdownUrl(
  rawUrl: string,
  allowRelative = false
): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    return false;
  }
  if (trimmed.startsWith('//')) {
    return false;
  }
  if (allowRelative && trimmed.startsWith('/')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:'
    );
  } catch {
    return false;
  }
}

const HASHTAG_TEST_REGEX = /^#[a-zA-Zа-яА-ЯіїєґІЇЄҐ0-9_]{2,40}$/;

function renderPlainWithLineBreaks(
  text: string,
  keyPrefix: string,
  preserveSingleNewlines: boolean
): React.ReactNode {
  if (!preserveSingleNewlines || !text.includes('\n')) {
    return <EmojiText text={text} />;
  }
  const lines = text.split('\n');
  return lines.map((line, idx) => (
    <React.Fragment key={`${keyPrefix}-nl-${idx}`}>
      {idx > 0 && <br />}
      {line ? <EmojiText text={line} /> : null}
    </React.Fragment>
  ));
}

function renderInlineTokens(
  input: string,
  options: {
    variant: MarkdownVariant;
    onSelectHashtag?: (tag: string) => void;
    onOpenProfile?: (username: string) => void;
    keyPrefix: string;
    depth?: number;
  }
): React.ReactNode[] {
  const {
    variant,
    onSelectHashtag,
    onOpenProfile,
    keyPrefix,
    depth = 0,
  } = options;
  const allowHashtags = variant === 'post' || Boolean(onSelectHashtag);
  const allowMentions = variant === 'post' || Boolean(onOpenProfile);
  const preserveNewlines = variant === 'post';

  if (!input || depth > 4) {
    return input
      ? [
          <React.Fragment key={`${keyPrefix}-plain`}>
            {renderPlainWithLineBreaks(input, keyPrefix, preserveNewlines)}
          </React.Fragment>,
        ]
      : [];
  }

  // Matches inline tokens in strict priority order so code, links, formatting, hashtags, and mentions stay intact
  const tokenRegex =
    /(`[^`\n]+`)|(\[([^\]\n]+)\]\(([^)\s]+)\))|(\*\*([^*\n]+)\*\*)|((?<![a-zA-Zа-яА-ЯіїєґІЇЄҐ0-9_])__([^_\n]+)__(?![a-zA-Zа-яА-ЯіїєґІЇЄҐ0-9_]))|(~~([^~\n]+)~~)|(\*([^*\n]+)\*)|((?<![a-zA-Zа-яА-ЯіїєґІЇЄҐ0-9_])_([^_\n]+)_(?![a-zA-Zа-яА-ЯіїєґІЇЄҐ0-9_]))|((?:^|(?<=[\s(\[{"'«]))#[a-zA-Zа-яА-ЯіїєґІЇЄҐ0-9_]{2,40})|((?:^|(?<=[\s(\[{"'«,:;]))@[a-zA-Z0-9._-]{3,20}(?<![.]))/g;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = tokenRegex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      const chunk = input.slice(lastIndex, match.index);
      nodes.push(
        <React.Fragment key={`${keyPrefix}-t-${tokenIdx++}`}>
          {renderPlainWithLineBreaks(
            chunk,
            `${keyPrefix}-c-${tokenIdx}`,
            preserveNewlines
          )}
        </React.Fragment>
      );
    }

    const full = match[0];

    if (match[1]) {
      // Inline code
      const codeBody = match[1].slice(1, -1);
      nodes.push(
        <code
          key={`${keyPrefix}-code-${tokenIdx++}`}
          className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800/90 text-slate-800 dark:text-slate-200 font-mono text-[0.87em] border border-slate-200/70 dark:border-slate-700/70 break-words"
        >
          {codeBody}
        </code>
      );
    } else if (match[2]) {
      // Markdown link [label](url)
      const label = match[3];
      const href = match[4];
      const safe = isSafeMarkdownUrl(href, variant === 'doc');
      if (safe) {
        const isExternal = !href.startsWith('/');
        nodes.push(
          <a
            key={`${keyPrefix}-link-${tokenIdx++}`}
            href={href}
            target={isExternal ? '_blank' : undefined}
            rel={isExternal ? 'noopener noreferrer' : undefined}
            onClick={(e) => e.stopPropagation()}
            className="text-sky-600 dark:text-sky-400 hover:underline font-medium break-all"
          >
            {renderInlineTokens(label, {
              variant,
              onSelectHashtag,
              onOpenProfile,
              keyPrefix: `${keyPrefix}-l-${tokenIdx}`,
              depth: depth + 1,
            })}
          </a>
        );
      } else {
        nodes.push(
          <React.Fragment key={`${keyPrefix}-unsafe-${tokenIdx++}`}>
            <EmojiText text={label} />
          </React.Fragment>
        );
      }
    } else if (match[5] || match[7]) {
      // Bold **...** or __...__
      const inner = match[6] ?? match[8] ?? '';
      nodes.push(
        <strong
          key={`${keyPrefix}-b-${tokenIdx++}`}
          className="font-bold text-slate-950 dark:text-white"
        >
          {renderInlineTokens(inner, {
            variant,
            onSelectHashtag,
            onOpenProfile,
            keyPrefix: `${keyPrefix}-b-${tokenIdx}`,
            depth: depth + 1,
          })}
        </strong>
      );
    } else if (match[9]) {
      // Strikethrough ~~...~~
      const inner = match[10] ?? '';
      nodes.push(
        <del
          key={`${keyPrefix}-s-${tokenIdx++}`}
          className="line-through text-slate-500 dark:text-slate-400"
        >
          {renderInlineTokens(inner, {
            variant,
            onSelectHashtag,
            onOpenProfile,
            keyPrefix: `${keyPrefix}-s-${tokenIdx}`,
            depth: depth + 1,
          })}
        </del>
      );
    } else if (match[11] || match[13]) {
      // Italic *...* or _..._
      const inner = match[12] ?? match[14] ?? '';
      nodes.push(
        <em key={`${keyPrefix}-i-${tokenIdx++}`} className="italic">
          {renderInlineTokens(inner, {
            variant,
            onSelectHashtag,
            onOpenProfile,
            keyPrefix: `${keyPrefix}-i-${tokenIdx}`,
            depth: depth + 1,
          })}
        </em>
      );
    } else if (match[15] && allowHashtags && HASHTAG_TEST_REGEX.test(full)) {
      const cleanTag = full.slice(1).toLowerCase();
      nodes.push(
        <button
          key={`${keyPrefix}-tag-${tokenIdx++}`}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelectHashtag?.(cleanTag);
          }}
          className="text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
        >
          {full}
        </button>
      );
    } else if (match[16] && allowMentions && isValidUsername(full)) {
      const cleanUsername = normalizeUsername(full);
      nodes.push(
        <button
          key={`${keyPrefix}-mention-${tokenIdx++}`}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenProfile?.(cleanUsername);
          }}
          className="text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
        >
          {full}
        </button>
      );
    } else {
      nodes.push(
        <React.Fragment key={`${keyPrefix}-raw-${tokenIdx++}`}>
          {renderPlainWithLineBreaks(
            full,
            `${keyPrefix}-r-${tokenIdx}`,
            preserveNewlines
          )}
        </React.Fragment>
      );
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < input.length) {
    const tail = input.slice(lastIndex);
    nodes.push(
      <React.Fragment key={`${keyPrefix}-tail`}>
        {renderPlainWithLineBreaks(tail, `${keyPrefix}-end`, preserveNewlines)}
      </React.Fragment>
    );
  }

  return nodes;
}

const CodeBlockView: React.FC<{
  code: string;
  lang: string;
  variant: MarkdownVariant;
}> = ({ code, lang, variant }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900 dark:bg-slate-950 text-slate-100 overflow-hidden my-1.5"
    >
      {(variant === 'doc' || lang) && (
        <div className="px-3 py-1.5 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between gap-2">
          <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            {lang || 'code'}
          </span>
          {variant === 'doc' && (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-400">Скопійовано</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Копіювати</span>
                </>
              )}
            </button>
          )}
        </div>
      )}
      <pre className="p-3 overflow-x-auto text-xs sm:text-[13px] leading-relaxed font-mono text-slate-100">
        <code>{code}</code>
      </pre>
    </div>
  );
};

type MarkdownBlock =
  | { type: 'code'; lang: string; code: string }
  | { type: 'heading'; level: number; text: string }
  | { type: 'hr' }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'paragraph'; text: string };

const TABLE_SEP_REGEX = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/;

function splitTableRow(line: string): string[] {
  const trimmed = line.trim();
  const stripped = trimmed.replace(/^\|/, '').replace(/\|$/, '');
  return stripped.split('|').map((cell) => cell.trim());
}

function isBlockStart(
  lines: string[],
  idx: number,
  allowTables: boolean
): boolean {
  const line = lines[idx];
  if (!line.trim()) return true;
  if (/^```/.test(line)) return true;
  if (/^(#{1,4})\s+.+$/.test(line)) return true;
  if (/^(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) return true;
  if (/^>\s?/.test(line)) return true;
  if (/^[-*]\s+.+$/.test(line)) return true;
  if (/^\d+\.\s+.+$/.test(line)) return true;
  if (
    allowTables &&
    line.includes('|') &&
    idx + 1 < lines.length &&
    TABLE_SEP_REGEX.test(lines[idx + 1].trim())
  ) {
    return true;
  }
  return false;
}

function parseMarkdownBlocks(
  raw: string,
  allowTables: boolean
): MarkdownBlock[] {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = line.match(/^```([a-zA-Z0-9_-]*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1] ?? '';
      i++;
      const codeLines: string[] = [];
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length && /^```\s*$/.test(lines[i])) {
        i++;
      }
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Heading
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2].trim(),
      });
      i++;
      continue;
    }

    // Table (doc variant)
    if (
      allowTables &&
      line.includes('|') &&
      i + 1 < lines.length &&
      TABLE_SEP_REGEX.test(lines[i + 1].trim())
    ) {
      const headers = splitTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // Unordered list
    if (/^[-*]\s+.+$/.test(line)) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^[-*]\s+(.+)$/);
        if (!m) break;
        items.push(m[1]);
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+.+$/.test(line)) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^\d+\.\s+(.+)$/);
        if (!m) break;
        items.push(m[1]);
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph
    const paraLines: string[] = [line];
    i++;
    while (i < lines.length && !isBlockStart(lines, i, allowTables)) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join('\n') });
  }

  return blocks;
}

export const MarkdownContent: React.FC<MarkdownContentProps> = ({
  content,
  variant = 'post',
  onSelectHashtag,
  onOpenProfile,
  className = '',
}) => {
  const blocks = parseMarkdownBlocks(content ?? '', variant === 'doc');
  const isDoc = variant === 'doc';

  if (blocks.length === 0) {
    return null;
  }

  return (
    <div
      className={`break-words text-slate-900 dark:text-slate-100 ${
        isDoc
          ? 'space-y-3.5 text-sm leading-relaxed'
          : 'space-y-2 text-[15px] leading-relaxed'
      } ${className}`}
    >
      {blocks.map((block, bIdx) => {
        const keyPrefix = `b-${bIdx}`;

        switch (block.type) {
          case 'code':
            return (
              <CodeBlockView
                key={keyPrefix}
                code={block.code}
                lang={block.lang}
                variant={variant}
              />
            );

          case 'hr':
            return (
              <hr
                key={keyPrefix}
                className="border-slate-200 dark:border-slate-800 my-3"
              />
            );

          case 'heading': {
            const inline = renderInlineTokens(block.text, {
              variant,
              onSelectHashtag,
              onOpenProfile,
              keyPrefix,
            });
            if (isDoc) {
              if (block.level === 1) {
                return (
                  <h1
                    key={keyPrefix}
                    className="text-xl font-extrabold tracking-tight text-slate-950 dark:text-white pt-1"
                  >
                    {inline}
                  </h1>
                );
              }
              if (block.level === 2) {
                return (
                  <h2
                    key={keyPrefix}
                    className="text-base font-bold text-slate-950 dark:text-white pt-2"
                  >
                    {inline}
                  </h2>
                );
              }
              if (block.level === 3) {
                return (
                  <h3
                    key={keyPrefix}
                    className="text-sm font-bold text-slate-900 dark:text-slate-100 pt-1"
                  >
                    {inline}
                  </h3>
                );
              }
              return (
                <h4
                  key={keyPrefix}
                  className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
                >
                  {inline}
                </h4>
              );
            }

            // Post variant headings (tastefully sized for feed posts)
            const headingCls =
              block.level === 1
                ? 'text-[17px] font-extrabold text-slate-950 dark:text-white'
                : block.level === 2
                ? 'text-base font-bold text-slate-950 dark:text-white'
                : 'text-[15px] font-bold text-slate-900 dark:text-slate-100';
            return (
              <p key={keyPrefix} className={headingCls}>
                {inline}
              </p>
            );
          }

          case 'blockquote':
            return (
              <blockquote
                key={keyPrefix}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/50 px-3.5 py-2.5 text-slate-700 dark:text-slate-300 text-[0.94em] space-y-1"
              >
                {block.lines.map((qLine, qIdx) =>
                  qLine.trim() ? (
                    <p key={`${keyPrefix}-q-${qIdx}`}>
                      {renderInlineTokens(qLine, {
                        variant,
                        onSelectHashtag,
                        onOpenProfile,
                        keyPrefix: `${keyPrefix}-q-${qIdx}`,
                      })}
                    </p>
                  ) : null
                )}
              </blockquote>
            );

          case 'ul':
            return (
              <ul
                key={keyPrefix}
                className="list-disc pl-5 space-y-1 text-slate-800 dark:text-slate-200"
              >
                {block.items.map((item, iIdx) => (
                  <li key={`${keyPrefix}-ul-${iIdx}`}>
                    {renderInlineTokens(item, {
                      variant,
                      onSelectHashtag,
                      onOpenProfile,
                      keyPrefix: `${keyPrefix}-ul-${iIdx}`,
                    })}
                  </li>
                ))}
              </ul>
            );

          case 'ol':
            return (
              <ol
                key={keyPrefix}
                className="list-decimal pl-5 space-y-1 text-slate-800 dark:text-slate-200"
              >
                {block.items.map((item, iIdx) => (
                  <li key={`${keyPrefix}-ol-${iIdx}`}>
                    {renderInlineTokens(item, {
                      variant,
                      onSelectHashtag,
                      onOpenProfile,
                      keyPrefix: `${keyPrefix}-ol-${iIdx}`,
                    })}
                  </li>
                ))}
              </ol>
            );

          case 'table':
            return (
              <div
                key={keyPrefix}
                className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800"
              >
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      {block.headers.map((header, hIdx) => (
                        <th
                          key={`${keyPrefix}-th-${hIdx}`}
                          className="px-3 py-2 font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap"
                        >
                          {renderInlineTokens(header, {
                            variant,
                            onSelectHashtag,
                            onOpenProfile,
                            keyPrefix: `${keyPrefix}-th-${hIdx}`,
                          })}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {block.rows.map((row, rIdx) => (
                      <tr
                        key={`${keyPrefix}-tr-${rIdx}`}
                        className="bg-white dark:bg-slate-950/30"
                      >
                        {block.headers.map((_, cIdx) => (
                          <td
                            key={`${keyPrefix}-td-${rIdx}-${cIdx}`}
                            className="px-3 py-2 text-slate-700 dark:text-slate-300 align-top"
                          >
                            {renderInlineTokens(row[cIdx] ?? '', {
                              variant,
                              onSelectHashtag,
                              onOpenProfile,
                              keyPrefix: `${keyPrefix}-td-${rIdx}-${cIdx}`,
                            })}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );

          case 'paragraph':
          default: {
            const normalizedText = isDoc
              ? block.text.replace(/\n+/g, ' ')
              : block.text;
            return (
              <p key={keyPrefix}>
                {renderInlineTokens(normalizedText, {
                  variant,
                  onSelectHashtag,
                  onOpenProfile,
                  keyPrefix,
                })}
              </p>
            );
          }
        }
      })}
    </div>
  );
};
