export interface ShortcutItem {
  keys: string[];
  label: string;
  group: 'Tools' | 'Edit' | 'Arrange' | 'View';
}

export const SHORTCUT_GROUPS: { title: ShortcutItem['group']; items: ShortcutItem[] }[] = [
  {
    title: 'Tools',
    items: [
      { keys: ['V'], label: 'Select & marquee', group: 'Tools' },
      { keys: ['H'], label: 'Hand (pan view)', group: 'Tools' },
      { keys: ['Space'], label: 'Hold to pan from any tool', group: 'Tools' },
      { keys: ['P'], label: 'Freehand pen', group: 'Tools' },
      { keys: ['M'], label: 'Highlighter', group: 'Tools' },
      { keys: ['R'], label: 'Rectangle', group: 'Tools' },
      { keys: ['Shift', 'R'], label: 'Rounded rectangle', group: 'Tools' },
      { keys: ['D'], label: 'Diamond', group: 'Tools' },
      { keys: ['O'], label: 'Ellipse', group: 'Tools' },
      { keys: ['A'], label: 'Arrow', group: 'Tools' },
      { keys: ['L'], label: 'Line', group: 'Tools' },
      { keys: ['T'], label: 'Text box', group: 'Tools' },
      { keys: ['N'], label: 'Sticky note', group: 'Tools' },
      { keys: ['E'], label: 'Eraser', group: 'Tools' },
    ],
  },
  {
    title: 'Edit',
    items: [
      { keys: ['Ctrl / ⌘', 'Z'], label: 'Undo', group: 'Edit' },
      { keys: ['Ctrl / ⌘', 'Y'], label: 'Redo', group: 'Edit' },
      { keys: ['Ctrl / ⌘', 'C'], label: 'Copy selected', group: 'Edit' },
      { keys: ['Ctrl / ⌘', 'V'], label: 'Paste', group: 'Edit' },
      { keys: ['Ctrl / ⌘', 'D'], label: 'Duplicate', group: 'Edit' },
      { keys: ['Ctrl / ⌘', 'A'], label: 'Select all', group: 'Edit' },
      { keys: ['Del'], label: 'Delete selected', group: 'Edit' },
      { keys: ['Esc'], label: 'Finish editing or clear selection', group: 'Edit' },
    ],
  },
  {
    title: 'Arrange',
    items: [
      { keys: ['Arrow'], label: 'Nudge selected items', group: 'Arrange' },
      { keys: ['Shift', 'Drag'], label: 'Lock proportions or snap angle', group: 'Arrange' },
      { keys: ['Alt', 'Drag'], label: 'Drag freely without snap guides', group: 'Arrange' },
      { keys: ['Ctrl / ⌘', 'G'], label: 'Group selected items', group: 'Arrange' },
      { keys: ['Ctrl / ⌘', 'Shift', 'G'], label: 'Ungroup items', group: 'Arrange' },
      { keys: ['Ctrl / ⌘', 'Shift', 'L'], label: 'Lock or unlock selection', group: 'Arrange' },
      { keys: ['Ctrl / ⌘', ']'], label: 'Bring forward', group: 'Arrange' },
      { keys: ['Ctrl / ⌘', '['], label: 'Send backward', group: 'Arrange' },
    ],
  },
  {
    title: 'View',
    items: [
      { keys: ['Scroll'], label: 'Pan with trackpad or wheel', group: 'View' },
      { keys: ['Ctrl / ⌘', 'Scroll'], label: 'Zoom at cursor', group: 'View' },
      { keys: ['Ctrl / ⌘', '0'], label: 'Reset zoom to 100%', group: 'View' },
      { keys: ['Shift', '1'], label: 'Fit everything in view', group: 'View' },
      { keys: ['G'], label: 'Switch background pattern', group: 'View' },
    ],
  },
];
