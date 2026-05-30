// Kiro Testbrief - Tasks Parser
// Extracts task status from a tasks.md file based on Markdown checkboxes.

import type { TaskStatus } from '../types.js';

/**
 * Parses a tasks.md file content and extracts task status from checkbox markers.
 *
 * Recognized syntax (case-insensitive 'x'):
 *   - [x] Completed task
 *   - [ ] Open task
 *   - [-] Skipped task → treated as not completed
 */
export function parseTasks(content: string): TaskStatus[] {
  const lines = content.split('\n');
  const tasks: TaskStatus[] = [];

  let inCodeBlock = false;
  let lastNumber = 0;

  for (const rawLine of lines) {
    const line = rawLine.replace(/\r$/, '');

    if (line.trim().startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    // Match: "- [x] Title" or "  - [ ] Title" or "- [-] Title"
    const match = line.match(/^\s*-\s+\[([xX\- ])\]\s+(.+)$/);
    if (!match) continue;

    const checkbox = match[1].toLowerCase();
    const titleRaw = match[2].trim();
    const completed = checkbox === 'x';

    // Try to extract a numeric ID like "1.2" from the start of the title
    const idMatch = titleRaw.match(/^(\d+(?:\.\d+)*)\s+(.+)$/);
    let id: string;
    let title: string;
    if (idMatch) {
      id = idMatch[1];
      title = idMatch[2];
    } else {
      lastNumber++;
      id = String(lastNumber);
      title = titleRaw;
    }

    tasks.push({ id, title, completed });
  }

  return tasks;
}
