interface Props {
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

/** A heading that shows or hides what's under it. */
export default function Toggle({ open, onToggle, children }: Props) {
  return (
    <button type="button" className="toggle-heading" aria-expanded={open} onClick={onToggle}>
      <span aria-hidden="true">{open ? '▾' : '▸'}</span> {children}
    </button>
  );
}
