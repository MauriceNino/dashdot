import { motion } from 'framer-motion';
import {
  type CSSProperties,
  createContext,
  forwardRef,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
  useContext,
} from 'react';
import { BeatLoader } from 'react-spinners';
import { useIsMobile } from '../services/mobile';
import { useTheme } from '../theme/theme-provider';
import { cn } from '../utils/cn';
import { AutoSizer } from './auto-sizer';

type Edges = [boolean, boolean, boolean, boolean];

/**
 * Set by the single widget view (fullscreen charts, e.g. for iframes), where
 * the charts fill the screen and radius and gap can be customized.
 */
export const SingleWidgetLayoutContext = createContext<
  { radius: string; gap: string } | undefined
>(undefined);

// Class names are spelled out in full, so that Tailwind can detect them
const getCornerClasses = ([top, right, bottom, left]: Edges) =>
  cn(
    top ? 'rounded-tl-[25px]' : 'rounded-tl-[10px]',
    right ? 'rounded-tr-[25px]' : 'rounded-tr-[10px]',
    bottom ? 'rounded-br-[25px]' : 'rounded-br-[10px]',
    left ? 'rounded-bl-[25px]' : 'rounded-bl-[10px]',
  );

type StatTextProps = {
  float: 'left' | 'right';
  offset?: string;
  size?: string;
  children?: ReactNode;
};
const StatText = ({ float, offset, size, children }: StatTextProps) => {
  const margin = offset ?? 'min(13%, 30px)';

  return (
    <p
      className={cn(
        'absolute top-0 z-2 text-fg/[66.67%]',
        float === 'left' ? 'left-0' : 'right-0',
      )}
      style={{
        [float === 'left' ? 'marginLeft' : 'marginRight']: margin,
        marginTop: margin,
        fontSize: size,
      }}
    >
      {children}
    </p>
  );
};

type ChartContainerProps = {
  contentLoaded: boolean;
  edges?: Edges;
  textLeft?: string;
  textRight?: string;
  textOffset?: string;
  textSize?: string;
  renderChart: (size: { width: number; height: number }) => ReactElement;
};

export const ChartContainer = motion(
  forwardRef<HTMLDivElement, ChartContainerProps>((props, ref) => {
    const theme = useTheme();
    const single = useContext(SingleWidgetLayoutContext);
    const corners = single
      ? undefined
      : getCornerClasses(props.edges ?? [true, true, true, true]);
    const radiusStyle = single ? { borderRadius: single.radius } : undefined;

    return (
      <div
        ref={ref}
        className={cn(
          'relative flex min-w-0 items-center justify-center bg-surface transition-[background-color] duration-300 ease-[ease]',
          // Soft shadow behind the container
          "before:absolute before:top-0 before:left-0 before:-z-1 before:h-full before:w-full before:rounded-[inherit] before:content-['']",
          corners,
          single
            ? 'before:[box-shadow:none]'
            : 'before:shadow-[-13px_-13px_35px_0px_rgba(0,0,0,0.15)]',
        )}
        style={radiusStyle}
      >
        {props.contentLoaded ? (
          <>
            <StatText
              float="left"
              offset={props.textOffset}
              size={props.textSize}
            >
              {props.textLeft}
            </StatText>
            <StatText
              float="right"
              offset={props.textOffset}
              size={props.textSize}
            >
              {props.textRight}
            </StatText>
            <AutoSizer
              className={cn('absolute overflow-hidden', corners)}
              style={{ overflow: 'hidden', ...radiusStyle }}
            >
              {(size) =>
                props.renderChart({
                  width: size.width ?? 0,
                  height: size.height ?? 0,
                })
              }
            </AutoSizer>
          </>
        ) : (
          <BeatLoader color={theme.colors.background} />
        )}
      </div>
    );
  }),
);

type MultiChartContainerProps = {
  columns?: number;
  gap?: number;
  children: ReactElement | ReactElement[];
} & Omit<HTMLAttributes<HTMLDivElement>, 'children'>;

export const MultiChartContainer = motion(
  forwardRef<HTMLDivElement, MultiChartContainerProps>(
    ({ children, columns, gap, ...props }, ref) => {
      const isMobile = useIsMobile();
      const single = useContext(SingleWidgetLayoutContext);

      return (
        <div
          {...props}
          ref={ref}
          className={cn(
            'relative min-w-0 flex-auto',
            isMobile && 'h-[270px]',
            single && 'h-screen w-screen',
            props.className,
          )}
        >
          <div
            className={cn(
              'right-[-10px] z-1 grid w-full grid-flow-row items-stretch justify-items-stretch gap-(--chart-gap)',
              isMobile
                ? 'relative bottom-0 h-full'
                : 'absolute bottom-[-10px] h-[110%]',
              single &&
                'relative right-[unset] bottom-[unset] h-screen w-screen',
            )}
            style={
              {
                gridTemplateColumns: `repeat(${columns ?? 1}, 1fr)`,
                '--chart-gap': single ? single.gap : `${gap ?? 20}px`,
              } as CSSProperties
            }
          >
            {children}
          </div>
        </div>
      );
    },
  ),
);
