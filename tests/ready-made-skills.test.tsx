// The skills that come with FullDots. Every file in src/client/skills/ready-made is checked here, so a new one
// needs no test of its own.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { redactForStorage } from '../src/server/redaction.js';
import {
  SKILL_DESCRIPTION_MAX,
  SKILL_NAME_MAX,
  withoutHidden,
} from '../src/shared/skills.js';
import { READY_MADE } from '../src/client/skills/ready-made';
import { ReadyMadeSkills } from '../src/client/skills/ReadyMadeSkills';

const files = import.meta.glob<string>('../src/client/skills/ready-made/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('a ready-made skill', () => {
  it.each(Object.entries(files))('%s is complete', (path, file) => {
    const name = /^name: (.+)$/m.exec(file)?.[1];
    const skill = READY_MADE.find((item) => item.name === name)!;
    expect(skill, 'starts with a name between --- lines').toBeDefined();
    // One convention for file names, so that the same skill is not added twice.
    expect(path.split('/').at(-1)).toBe(
      `${skill.name.toLowerCase().replaceAll(' ', '-')}.md`,
    );
    expect(skill.name.length).toBeLessThanOrEqual(SKILL_NAME_MAX);
    expect(skill.description).toMatch(/^When .+\.$/);
    expect(skill.description.length).toBeLessThanOrEqual(SKILL_DESCRIPTION_MAX);
    // Short enough that the owner reads all of it before they save it.
    expect(skill.text.length).toBeGreaterThan(200);
    expect(skill.text.length).toBeLessThanOrEqual(4000);
    // What the owner sees is what is stored, and what the Dot gets.
    expect(withoutHidden(file)).toBe(file);
    expect(redactForStorage(skill.text)).toBe(skill.text);
    expect(skill).toMatchObject({ fromOthers: false, dotIds: [] });
  });

  it('has a name of its own', () => {
    const names = READY_MADE.map(({ name }) => name.toLowerCase());
    expect(names.length).toBe(Object.keys(files).length);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('the list in Settings', () => {
  let view: ReactTestRenderer;
  afterEach(() => {
    act(() => view.unmount());
    vi.unstubAllGlobals();
  });
  const show = (taken: string[]) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const onOpen = vi.fn();
    act(() => {
      view = create(<ReadyMadeSkills taken={taken} onOpen={onOpen} />);
    });
    return onOpen;
  };

  it('opens a skill, and stores nothing by itself', () => {
    const onOpen = show([]);
    const buttons = view.root.findAllByType('button');
    expect(buttons).toHaveLength(READY_MADE.length);
    act(() => buttons[0]!.props.onClick());
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(READY_MADE[0]);
  });

  it('leaves out what is there already', () => {
    show([READY_MADE[0]!.name.toUpperCase()]);
    expect(view.root.findAllByType('button')).toHaveLength(
      READY_MADE.length - 1,
    );
    act(() => view.unmount());
    show(READY_MADE.map(({ name }) => name));
    expect(view.toJSON()).toBeNull();
  });
});
