import type { ComponentProps, FC } from 'react';
import { cn } from '../utils/cn';

export const ThemedText: FC<ComponentProps<'p'>> = ({
  className,
  ...props
}) => <p className={cn('inline-block text-fg', className)} {...props} />;
