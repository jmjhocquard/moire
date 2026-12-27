import { Popover } from '@base-ui/react/popover';
import { BookmarkPlus, Ellipsis, Search, Trash2 } from 'lucide-react';
import {
  type Dispatch,
  type KeyboardEvent,
  memo,
  type Ref,
  type SetStateAction,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Composition } from '../engine/composition';
import { CATEGORIES, type Category, categoryOf, STUDIES, type Study } from '../engine/studies';
import { describeArtwork } from './copy';
import { focusLater } from './focus';
import type { Moves } from './motion';
import { Picture } from './Picture';
import { compositionOf, MOST, type Saved, useSaved } from './saved';

type Shelf = 'All' | Category | 'Kept';

/** What the library shows. The app keeps it, since the library comes and goes. */
export interface Filter {
  shelf: Shelf;
  text: string;
}

interface LibraryProps {
  filter: Filter;
  onFilter: Dispatch<SetStateAction<Filter>>;
  moves?: Moves | undefined;
  /** The study that is open, unless an artwork kept here is. */
  study: Study | null;
  onStudy(study: Study): void;
  /** The artwork to keep, asked for once it is wanted. */
  latest(): Composition;
  /** The name to suggest for an artwork that is kept. */
  name: string;
  /** The kept artwork that is open. */
  own: Saved | undefined;
  onPick(id: string, composition: Composition): void;
  onMessage(text: string, undo?: () => void): void;
  ref?: Ref<HTMLElement>;
}

const UNCHANGED = 'This browser did not let the page change what is kept.';

const wordsOf = (name: string, note: string, composition: Composition) =>
  `${name} ${note} ${describeArtwork(composition)}`.toLowerCase();

interface SavedMenuProps {
  item: Saved;
  onRename(name: string): void;
  onDelete(): void;
}

/** Rename or delete an artwork that was kept. */
function SavedMenu({ item, onRename, onDelete }: SavedMenuProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(item.name);
  const commit = () => {
    const next = name.trim();
    if (next && next !== item.name) onRename(next);
    else setName(item.name);
  };
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) setName(item.name);
        setOpen(next);
      }}
    >
      <Popover.Trigger className="more" aria-label={`Rename or delete ${item.name}`}>
        <Ellipsis aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className="positioner" align="end" sideOffset={6} collisionPadding={8}>
          <Popover.Popup className="popup ink-popup">
            <Popover.Title className="popup-title">Kept artwork</Popover.Title>
            <div className="ink-fields">
              <input
                className="hex"
                aria-label="Name"
                maxLength={40}
                value={name}
                onChange={(event) => setName(event.target.value)}
                onBlur={commit}
                onKeyDown={(event) => {
                  // Escape closes the popup and leaves the name as it was.
                  if (event.key === 'Escape') setName(item.name);
                  if (event.key !== 'Enter') return;
                  commit();
                  setOpen(false);
                }}
              />
              <button
                type="button"
                className="icon-button"
                aria-label={`Delete ${item.name}`}
                onClick={onDelete}
              >
                <Trash2 aria-hidden="true" />
              </button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** With many artworks, a stop at each would make the Tab key useless, so arrow keys go between them. */
function walk(event: KeyboardEvent<HTMLElement>) {
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>('.study')];
  const at = items.indexOf(event.target as HTMLElement);
  if (at < 0) return;
  const top = (item: HTMLElement | undefined) => Math.round(item?.getBoundingClientRect().top ?? 0);
  const columns = items.filter((item) => top(item) === top(items[at])).length;
  const next = {
    ArrowLeft: at - 1,
    ArrowRight: at + 1,
    ArrowUp: at - columns,
    ArrowDown: at + columns,
    Home: 0,
    End: items.length - 1,
  }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  items[Math.min(items.length - 1, Math.max(0, next))]?.focus();
}

/** Every study by kind, and the artworks kept in this browser. Nothing here follows a slider. */
export const Library = memo(function Library(props: LibraryProps) {
  const { study, onStudy, latest, name, own: opened, onPick, onMessage, moves, ref } = props;
  const { filter, onFilter } = props;
  const { shelf, text } = filter;
  const saved = useSaved();
  const kept = useMemo(
    () =>
      saved.list.flatMap((item) => {
        const made = compositionOf(item);
        return made ? [{ item, composition: made }] : [];
      }),
    [saved.list],
  );
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (all: string) => words.every((word) => all.includes(word));
  const studies = STUDIES.filter(
    (item) =>
      shelf !== 'Kept' &&
      (shelf === 'All' || categoryOf(item) === shelf) &&
      matches(wordsOf(item.name, item.note, item.composition)),
  );
  const own = kept.filter(
    ({ item, composition: made }) =>
      (shelf === 'Kept' || shelf === 'All') && matches(wordsOf(item.name, 'kept', made)),
  );
  const nothing = studies.length + own.length === 0;
  // Tab comes to the open study, or to the first artwork where that one is not listed.
  const stop =
    studies.find((item) => item === study)?.id ??
    own.find(({ item }) => item.id === opened?.id)?.item.id ??
    own[0]?.item.id ??
    studies[0]?.id;
  const shelves = useRef<HTMLDivElement>(null);

  function remove(item: Saved) {
    const at = saved.list.indexOf(item);
    const shown = own.findIndex((other) => other.item === item);
    if (!saved.remove(item.id)) {
      onMessage(UNCHANGED);
      return;
    }
    onMessage(`Deleted ${item.name}.`, () => {
      saved.restore(item, at);
      // The button that was pressed goes away, and the artwork may be out of sight.
      focusLater(
        () =>
          shelves.current?.querySelector(`[data-id="${item.id}"]`) ??
          document.querySelector('[role=tab][aria-selected=true], .tool'),
      );
    });
    // On to the artwork that takes its place, or the one before it.
    focusLater(() => {
      const left = shelves.current?.querySelectorAll('.study') ?? [];
      return (
        left[Math.min(shown, left.length - 1)] ??
        shelves.current?.parentElement?.querySelector('select')
      );
    });
  }

  return (
    <nav className="library" aria-label="Library" ref={ref} {...moves}>
      <div className="library-tools">
        <label className="search">
          <Search aria-hidden="true" />
          <input
            type="search"
            aria-label="Search the library"
            placeholder="Search"
            value={text}
            onChange={(event) => onFilter({ shelf, text: event.target.value })}
          />
        </label>
        <select
          aria-label="Kind of artwork"
          value={shelf}
          onChange={(event) => onFilter({ text, shelf: event.target.value as Shelf })}
        >
          {(['All', ...CATEGORIES, 'Kept'] as Shelf[]).map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        <button
          type="button"
          className="tool"
          onClick={() => {
            const result = saved.add(name, latest());
            // Otherwise nothing would show that it is there.
            if (result === 'kept') onFilter({ text: '', shelf: shelf === 'All' ? 'All' : 'Kept' });
            onMessage(
              {
                kept: `Kept ${name} in this browser, under Kept.`,
                full: `The library holds ${MOST} kept artworks. Delete one first, or copy the link.`,
                refused:
                  'This browser does not let the page store anything. Copy the link instead.',
              }[result],
            );
          }}
        >
          <BookmarkPlus aria-hidden="true" />
          Keep
        </button>
      </div>
      <div ref={shelves} className="shelf" role="toolbar" aria-label="Artworks" onKeyDown={walk}>
        {own.map(({ item, composition: made }) => (
          <div key={item.id} className="kept">
            <button
              type="button"
              className="study"
              data-id={item.id}
              tabIndex={item.id === stop ? 0 : -1}
              aria-pressed={item.id === opened?.id && !study}
              onClick={() => onPick(item.id, made)}
            >
              <Picture composition={made} width={88} height={66} zoom={1.5} />
              <span>{item.name}</span>
            </button>
            <SavedMenu
              item={item}
              onRename={(next) => {
                if (!saved.rename(item.id, next)) onMessage(UNCHANGED);
              }}
              onDelete={() => remove(item)}
            />
          </div>
        ))}
        {studies.map((item) => (
          <button
            type="button"
            key={item.id}
            className="study"
            tabIndex={item.id === stop ? 0 : -1}
            aria-pressed={item === study}
            onClick={() => onStudy(item)}
          >
            <Picture composition={item.composition} width={88} height={66} zoom={1.5} />
            <span>{item.name}</span>
          </button>
        ))}
        {nothing && (
          <p className="hint">
            {shelf === 'Kept' && !text
              ? 'Nothing kept yet. Keep stores this artwork in this browser only.'
              : 'Nothing fits. Try fewer letters or another kind.'}
          </p>
        )}
      </div>
    </nav>
  );
});
