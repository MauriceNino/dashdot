import { faExclamationTriangle } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { FC } from 'react';
import { ThemedText } from '../components/text';
import { useTheme } from '../theme/theme-provider';

type ErrorWidgetProps = {
  errorText: string;
};
export const ErrorWidget: FC<ErrorWidgetProps> = ({ errorText }) => {
  const theme = useTheme();

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-[50px] p-[30px]">
      <FontAwesomeIcon
        icon={faExclamationTriangle}
        color={theme.colors.text}
        size="5x"
      />
      <ThemedText>{errorText}</ThemedText>
    </div>
  );
};
