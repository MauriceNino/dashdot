import { motion } from 'framer-motion';
import { forwardRef } from 'react';
import { useIsMobile } from '../services/mobile';
import { cn } from '../utils/cn';

type GlassPaneProps = {
  grow?: number;
  minWidth?: number;
  enableTilt?: boolean;
  children?: React.ReactNode;
};

export const GlassPane = motion(
  forwardRef<HTMLDivElement, GlassPaneProps>((props, ref) => {
    const isMobile = useIsMobile();

    return (
      <div
        ref={ref}
        className={cn(
          'flex min-h-[360px] rounded-[25px] border border-fg/20 bg-surface/[26.67%] backdrop-blur-[20px]',
          isMobile ? 'w-full basis-auto' : 'max-h-[500px] basis-0',
        )}
        style={{
          minWidth: isMobile ? 0 : (props.minWidth ?? 350),
          flexGrow: props.grow ?? 1,
        }}
      >
        {props.children}
      </div>
    );
  }),
);
