import type { ComponentProps } from 'react';
import { Icon, type IconName } from '../Icon';

type IconButtonProps = Omit<ComponentProps<'button'>, 'children' | 'aria-label'> & {
  /** Accessible name describing the action, not the icon shape. */
  label: string;
  icon: IconName;
};

export function IconButton({
  label,
  icon,
  className = 'icon-button',
  type = 'button',
  ...props
}: IconButtonProps) {
  return (
    <button {...props} type={type} className={className} aria-label={label}>
      <Icon name={icon} />
    </button>
  );
}
