import { describe, it, expect } from 'vitest';
import { parseTasks } from '../../../src/context-collector/tasks-parser.js';

describe('parseTasks', () => {
  it('detects completed tasks marked with [x]', () => {
    const result = parseTasks('- [x] 1.1 Setup project');
    expect(result).toHaveLength(1);
    expect(result[0].completed).toBe(true);
    expect(result[0].id).toBe('1.1');
    expect(result[0].title).toBe('Setup project');
  });

  it('detects open tasks marked with [ ]', () => {
    const result = parseTasks('- [ ] 1.2 Write tests');
    expect(result[0].completed).toBe(false);
  });

  it('handles tasks without numeric IDs', () => {
    const result = parseTasks('- [x] Generic task');
    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('Generic task');
  });

  it('counts the number of tasks correctly', () => {
    const content = `# Tasks

- [x] 1.1 First
- [ ] 1.2 Second
- [x] 2.1 Third
- [ ] 2.2 Fourth
`;
    const result = parseTasks(content);
    expect(result).toHaveLength(4);
    expect(result.filter(t => t.completed)).toHaveLength(2);
  });

  it('treats [-] as not completed', () => {
    const result = parseTasks('- [-] 1.1 Skipped');
    expect(result[0].completed).toBe(false);
  });

  it('skips lines inside code blocks', () => {
    const content = `\`\`\`
- [x] Inside code block
\`\`\`
- [x] Real task
`;
    const result = parseTasks(content);
    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('Real task');
  });

  it('returns empty array when no tasks present', () => {
    expect(parseTasks('Just some text')).toEqual([]);
  });

  it('handles indented sub-tasks', () => {
    const content = `- [x] 1 Top
  - [ ] 1.1 Sub
  - [x] 1.2 Another sub
`;
    const result = parseTasks(content);
    expect(result).toHaveLength(3);
  });
});
